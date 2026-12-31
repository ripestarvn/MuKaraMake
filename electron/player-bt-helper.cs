// MuKaraMake Bluetooth helper: a Windows RFCOMM server with an SDP record.
// It is compiled on first use with the .NET Framework csc.exe (see player-bt.cjs),
// so the app needs no extra runtime and no extra package.
//
// stdin  (one command per line):
//   SEND <connId> <base64>     write bytes to the phone connection
//   STOP                       remove the SDP record, close sockets and exit
// stdout (one JSON object per line):
//   {"t":"info","channel":N,"name":"<computer name>"}
//   {"t":"connect","id":N}
//   {"t":"data","id":N,"b64":"..."}
//   {"t":"close","id":N}
//   {"t":"error","message":"..."}
//
// The phone connects with the standard RFCOMM UUID below. It is the same
// UUID as SERVICE_UUID in phone/android/.../MuKaraLocalPlugin.java.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class MuKaraBt
{
    private const int AF_BTH = 32;
    private const int SOCK_STREAM = 1;
    private const int BTHPROTO_RFCOMM = 3;
    private const int NS_BTH = 16;
    private const int RNRSERVICE_REGISTER = 0;
    private const int RNRSERVICE_DELETE = 2;
    private const string ServiceUuid = "8f2b6c1e-4a7d-4e9b-9c3a-5d6e7f8a9b0c";
    private const string ServiceName = "MuKaraMake";

    private static IntPtr listenSocket = new IntPtr(-1);
    private static IntPtr clientSocket = new IntPtr(-1);
    private static int connSeq = 0;
    private static int activeConn = 0;
    private static IntPtr sdpHandle = IntPtr.Zero;
    private static readonly object writeLock = new object();
    private static readonly object stateLock = new object();
    private static volatile bool stopping = false;

    [StructLayout(LayoutKind.Sequential)]
    private struct WSAQUERYSET
    {
        public int dwSize;
        public IntPtr lpszServiceInstanceName;
        public IntPtr lpServiceClassId;
        public IntPtr lpVersion;
        public IntPtr lpszComment;
        public uint dwNameSpace;
        public IntPtr lpNSProviderId;
        public IntPtr lpszContext;
        public uint dwNumberOfProtocols;
        public IntPtr lpafpProtocols;
        public IntPtr lpszQueryString;
        public uint dwNumberOfCsAddrs;
        public IntPtr lpcsaBuffer;
        public uint dwOutputFlags;
        public IntPtr lpBlob;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct BLOB
    {
        public int cbSize;
        public IntPtr pBlob;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SOCKET_ADDRESS
    {
        public IntPtr lpSockaddr;
        public int iSockaddrLength;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct CSADDR_INFO
    {
        public SOCKET_ADDRESS LocalAddr;
        public SOCKET_ADDRESS RemoteAddr;
        public int iSocketType;
        public int iProtocol;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WSADATA
    {
        public ushort wVersion;
        public ushort wHighVersion;
        public ushort iMaxSockets;
        public ushort iMaxUdpDg;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 257)]
        public string szDescription;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 129)]
        public string szSystemStatus;
    }

    [DllImport("ws2_32.dll")]
    private static extern int WSAStartup(ushort version, out WSADATA data);

    [DllImport("ws2_32.dll", SetLastError = true)]
    private static extern IntPtr socket(int af, int type, int protocol);

    [DllImport("ws2_32.dll", SetLastError = true)]
    private static extern int bind(IntPtr s, byte[] name, int namelen);

    [DllImport("ws2_32.dll", SetLastError = true)]
    private static extern int getsockname(IntPtr s, byte[] name, ref int namelen);

    [DllImport("ws2_32.dll", SetLastError = true)]
    private static extern int listen(IntPtr s, int backlog);

    [DllImport("ws2_32.dll", SetLastError = true)]
    private static extern IntPtr accept(IntPtr s, IntPtr addr, IntPtr addrlen);

    [DllImport("ws2_32.dll", SetLastError = true)]
    private static extern int recv(IntPtr s, byte[] buf, int len, int flags);

    [DllImport("ws2_32.dll", SetLastError = true)]
    private static extern int send(IntPtr s, byte[] buf, int len, int flags);

    [DllImport("ws2_32.dll", SetLastError = true)]
    private static extern int closesocket(IntPtr s);

    [DllImport("ws2_32.dll", EntryPoint = "WSASetServiceW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern int WSASetService(ref WSAQUERYSET qs, int op, int flags);

    [DllImport("ws2_32.dll")]
    private static extern int WSAGetLastError();

    private static bool IsValid(IntPtr s)
    {
        return s != new IntPtr(-1) && s != IntPtr.Zero;
    }

    private static string Quote(string s)
    {
        StringBuilder sb = new StringBuilder();
        sb.Append('"');
        string text = s == null ? "" : s;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            if (c == '"') sb.Append("\\\"");
            else if (c == '\\') sb.Append("\\\\");
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < 32) sb.Append("\\u").Append(((int)c).ToString("x4"));
            else sb.Append(c);
        }
        sb.Append('"');
        return sb.ToString();
    }

    private static void Emit(string json)
    {
        Console.Out.WriteLine(json);
        Console.Out.Flush();
    }

    private static void EmitError(string message)
    {
        Emit("{\"t\":\"error\",\"message\":" + Quote(message) + "}");
    }

    /* ------------------------------------------------------------ SDP record */

    private static byte[] Bytes(params byte[] values)
    {
        return values;
    }

    private static byte[] Concat(params byte[][] parts)
    {
        List<byte> list = new List<byte>();
        for (int i = 0; i < parts.Length; i++) list.AddRange(parts[i]);
        return list.ToArray();
    }

    /** SDP data element sequence (type 6) with the smallest length header. */
    private static byte[] Seq(byte[] payload)
    {
        if (payload.Length <= 0xFF)
        {
            return Concat(Bytes((byte)0x35, (byte)payload.Length), payload);
        }
        if (payload.Length <= 0xFFFF)
        {
            return Concat(Bytes(0x36, (byte)((payload.Length >> 8) & 0xff), (byte)(payload.Length & 0xff)), payload);
        }
        return Concat(Bytes(0x37, (byte)((payload.Length >> 24) & 0xff), (byte)((payload.Length >> 16) & 0xff), (byte)((payload.Length >> 8) & 0xff), (byte)(payload.Length & 0xff)), payload);
    }

    private static byte[] Uint8(int v)
    {
        return Bytes(0x08, (byte)(v & 0xff));
    }

    private static byte[] Uint16(int v)
    {
        return Bytes(0x09, (byte)((v >> 8) & 0xff), (byte)(v & 0xff));
    }

    private static byte[] Uuid16(int v)
    {
        return Bytes(0x19, (byte)((v >> 8) & 0xff), (byte)(v & 0xff));
    }

    private static byte[] Uuid128(string uuid)
    {
        string hex = uuid.Replace("-", "");
        List<byte> list = new List<byte>();
        list.Add(0x1C);
        for (int i = 0; i + 1 < hex.Length; i += 2)
        {
            list.Add(Convert.ToByte(hex.Substring(i, 2), 16));
        }
        return list.ToArray();
    }

    private static byte[] Text(string text)
    {
        byte[] raw = Encoding.UTF8.GetBytes(text);
        if (raw.Length <= 0xFF) return Concat(Bytes(0x25, (byte)raw.Length), raw);
        return Concat(Bytes(0x26, (byte)((raw.Length >> 8) & 0xff), (byte)(raw.Length & 0xff)), raw);
    }

    private static byte[] Attr(int id, byte[] value)
    {
        return Concat(Bytes(0x09, (byte)((id >> 8) & 0xff), (byte)(id & 0xff)), value);
    }

    /** One SDP service record for the MuKaraMake RFCOMM service. */
    private static byte[] BuildSdpRecord(int channel)
    {
        // ServiceClassIDList: our 128-bit service UUID
        byte[] classList = Seq(Concat(Uuid128(ServiceUuid)));
        // ProtocolDescriptorList: L2CAP (PSM 1) -> RFCOMM (channel)
        byte[] l2cap = Seq(Concat(Uuid16(0x0100), Uint16(0x0001)));
        byte[] rfcomm = Seq(Concat(Uuid16(0x0003), Uint8(channel)));
        byte[] pdl = Seq(Concat(l2cap, rfcomm));
        // BrowseGroupList: PublicBrowseRoot
        byte[] browse = Seq(Concat(Uuid16(0x1002)));
        // LanguageBaseAttributeIDList: "en", UTF-8, base 0x0100
        byte[] lang = Seq(Concat(Uint16(0x656e), Uint16(0x006a), Uint16(0x0100)));
        // ServiceName
        byte[] name = Text(ServiceName);
        return Seq(Concat(
            Attr(0x0001, classList),
            Attr(0x0004, pdl),
            Attr(0x0005, browse),
            Attr(0x0006, lang),
            Attr(0x0100, name)
        ));
    }

    private static IntPtr RegisterSdp(byte[] sockaddr, int channel)
    {
        byte[] record = BuildSdpRecord(channel);
        int headerSize = 2 * IntPtr.Size + 7 * 4; // BTH_SET_SERVICE without pRecord[1]
        int total = headerSize + record.Length;
        IntPtr ver = Marshal.AllocHGlobal(4);
        Marshal.WriteInt32(ver, 1);
        IntPtr handle = Marshal.AllocHGlobal(IntPtr.Size);
        Marshal.WriteIntPtr(handle, IntPtr.Zero);
        IntPtr blobData = Marshal.AllocHGlobal(total);
        for (int i = 0; i < total; i++) Marshal.WriteByte(blobData, i, 0);
        // pSdpVersion, pRecordHandle
        Marshal.WriteIntPtr(blobData, 0, ver);
        Marshal.WriteIntPtr(blobData, IntPtr.Size, handle);
        // fCodService = 0, Reserved[5] = 0, ulRecordLength
        Marshal.WriteInt32(blobData, 2 * IntPtr.Size, 0);
        Marshal.WriteInt32(blobData, 2 * IntPtr.Size + 6 * 4, record.Length);
        Marshal.Copy(record, 0, new IntPtr(blobData.ToInt64() + headerSize), record.Length);

        BLOB blob = new BLOB();
        blob.cbSize = total;
        blob.pBlob = blobData;
        IntPtr blobPtr = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(BLOB)));
        Marshal.StructureToPtr(blob, blobPtr, false);

        IntPtr localAddr = Marshal.AllocHGlobal(sockaddr.Length);
        Marshal.Copy(sockaddr, 0, localAddr, sockaddr.Length);
        CSADDR_INFO csa = new CSADDR_INFO();
        csa.LocalAddr.lpSockaddr = localAddr;
        csa.LocalAddr.iSockaddrLength = sockaddr.Length;
        csa.RemoteAddr.lpSockaddr = IntPtr.Zero;
        csa.RemoteAddr.iSockaddrLength = 0;
        csa.iSocketType = SOCK_STREAM;
        csa.iProtocol = BTHPROTO_RFCOMM;
        IntPtr csaPtr = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(CSADDR_INFO)));
        Marshal.StructureToPtr(csa, csaPtr, false);

        WSAQUERYSET qs = new WSAQUERYSET();
        qs.dwSize = Marshal.SizeOf(typeof(WSAQUERYSET));
        qs.dwNameSpace = NS_BTH;
        qs.dwNumberOfCsAddrs = 1;
        qs.lpcsaBuffer = csaPtr;
        qs.lpBlob = blobPtr;
        int r = WSASetService(ref qs, RNRSERVICE_REGISTER, 0);
        int err = r == -1 ? WSAGetLastError() : 0;
        IntPtr recHandle = IntPtr.Zero;
        if (r != -1) recHandle = Marshal.ReadIntPtr(handle);
        Marshal.FreeHGlobal(ver);
        Marshal.FreeHGlobal(handle);
        Marshal.FreeHGlobal(blobData);
        Marshal.FreeHGlobal(blobPtr);
        Marshal.FreeHGlobal(localAddr);
        Marshal.FreeHGlobal(csaPtr);
        if (r == -1) throw new Exception("SDP register failed (WSA error " + err + ")");
        return recHandle;
    }

    private static void UnregisterSdp(IntPtr handle)
    {
        if (handle == IntPtr.Zero) return;
        int headerSize = 2 * IntPtr.Size + 7 * 4;
        IntPtr ver = Marshal.AllocHGlobal(4);
        Marshal.WriteInt32(ver, 1);
        IntPtr h = Marshal.AllocHGlobal(IntPtr.Size);
        Marshal.WriteIntPtr(h, handle);
        IntPtr blobData = Marshal.AllocHGlobal(headerSize + 1);
        for (int i = 0; i < headerSize + 1; i++) Marshal.WriteByte(blobData, i, 0);
        Marshal.WriteIntPtr(blobData, 0, ver);
        Marshal.WriteIntPtr(blobData, IntPtr.Size, h);
        BLOB blob = new BLOB();
        blob.cbSize = headerSize + 1;
        blob.pBlob = blobData;
        IntPtr blobPtr = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(BLOB)));
        Marshal.StructureToPtr(blob, blobPtr, false);
        WSAQUERYSET qs = new WSAQUERYSET();
        qs.dwSize = Marshal.SizeOf(typeof(WSAQUERYSET));
        qs.dwNameSpace = NS_BTH;
        qs.lpBlob = blobPtr;
        try
        {
            WSASetService(ref qs, RNRSERVICE_DELETE, 0);
        }
        catch
        {
            // ignore: the process is closing anyway
        }
        Marshal.FreeHGlobal(ver);
        Marshal.FreeHGlobal(h);
        Marshal.FreeHGlobal(blobData);
        Marshal.FreeHGlobal(blobPtr);
    }

    /* ------------------------------------------------------------- sockets */

    private static void AcceptLoop()
    {
        while (!stopping)
        {
            IntPtr s = accept(listenSocket, IntPtr.Zero, IntPtr.Zero);
            if (!IsValid(s))
            {
                if (stopping) break;
                Thread.Sleep(100);
                continue;
            }
            int id;
            IntPtr old;
            lock (stateLock)
            {
                id = ++connSeq;
                old = clientSocket;
                clientSocket = s;
                activeConn = id;
            }
            if (IsValid(old))
            {
                try { closesocket(old); } catch { }
                Emit("{\"t\":\"close\",\"id\":" + (id - 1) + "}");
            }
            Emit("{\"t\":\"connect\",\"id\":" + id + "}");
            Thread reader = new Thread(delegate() { ReadLoop(id, s); });
            reader.IsBackground = true;
            reader.Start();
        }
    }

    private static void ReadLoop(int id, IntPtr s)
    {
        byte[] buf = new byte[8192];
        while (!stopping)
        {
            int n = recv(s, buf, buf.Length, 0);
            if (n <= 0) break;
            byte[] chunk = new byte[n];
            Array.Copy(buf, chunk, n);
            Emit("{\"t\":\"data\",\"id\":" + id + ",\"b64\":\"" + Convert.ToBase64String(chunk) + "\"}");
        }
        lock (stateLock)
        {
            if (clientSocket == s)
            {
                try { closesocket(clientSocket); } catch { }
                clientSocket = new IntPtr(-1);
            }
            if (activeConn == id) activeConn = 0;
        }
        Emit("{\"t\":\"close\",\"id\":" + id + "}");
    }

    private static void SendToPhone(int id, byte[] data)
    {
        lock (writeLock)
        {
            if (id != activeConn || !IsValid(clientSocket)) return;
            int offset = 0;
            while (offset < data.Length)
            {
                int part = data.Length - offset;
                byte[] slice = data;
                if (offset > 0 || part < data.Length)
                {
                    slice = new byte[part];
                    Array.Copy(data, offset, slice, 0, part);
                }
                int n = send(clientSocket, slice, part, 0);
                if (n <= 0) break;
                offset += n;
            }
        }
    }

    private static void Stop()
    {
        if (stopping) return;
        stopping = true;
        try { closesocket(listenSocket); } catch { }
        try { if (IsValid(clientSocket)) closesocket(clientSocket); } catch { }
        try { UnregisterSdp(sdpHandle); } catch { }
        sdpHandle = IntPtr.Zero;
    }

    private static void StdinLoop()
    {
        try
        {
            string line;
            while ((line = Console.In.ReadLine()) != null)
            {
                line = line.Trim();
                if (line.Length == 0) continue;
                if (line == "STOP") { Stop(); break; }
                if (line.StartsWith("SEND "))
                {
                    string[] parts = line.Split(new char[] { ' ' }, 3);
                    if (parts.Length < 3) continue;
                    int id;
                    if (!int.TryParse(parts[1], out id)) continue;
                    byte[] data;
                    try { data = Convert.FromBase64String(parts[2]); } catch { continue; }
                    SendToPhone(id, data);
                }
            }
        }
        catch
        {
            // stdin closed
        }
        Stop();
    }

    private static int Main(string[] args)
    {
        try
        {
            WSADATA wsa;
            if (WSAStartup(0x0202, out wsa) != 0)
            {
                EmitError("Winsock startup failed.");
                return 1;
            }
            listenSocket = socket(AF_BTH, SOCK_STREAM, BTHPROTO_RFCOMM);
            if (!IsValid(listenSocket))
            {
                EmitError("Bluetooth socket failed (WSA error " + WSAGetLastError() + ").");
                return 1;
            }
            // SOCKADDR_BTH (30 bytes, pack 1): family, 8-byte address, 16-byte UUID, 4-byte port
            byte[] sa = new byte[30];
            sa[0] = (byte)(AF_BTH & 0xff);
            sa[1] = (byte)((AF_BTH >> 8) & 0xff);
            // BT_PORT_ANY = 0xFFFFFFFF lets Windows pick the RFCOMM channel
            sa[26] = 0xff; sa[27] = 0xff; sa[28] = 0xff; sa[29] = 0xff;
            if (bind(listenSocket, sa, sa.Length) != 0)
            {
                int err = WSAGetLastError();
                closesocket(listenSocket);
                EmitError("Bluetooth bind failed (WSA error " + err + "). Check that Bluetooth is on.");
                return 1;
            }
            int len = sa.Length;
            if (getsockname(listenSocket, sa, ref len) != 0)
            {
                int err = WSAGetLastError();
                closesocket(listenSocket);
                EmitError("Bluetooth getsockname failed (WSA error " + err + ").");
                return 1;
            }
            int channel = sa[26];
            if (listen(listenSocket, 2) != 0)
            {
                int err = WSAGetLastError();
                closesocket(listenSocket);
                EmitError("Bluetooth listen failed (WSA error " + err + ").");
                return 1;
            }
            sdpHandle = RegisterSdp(sa, channel);
            Emit("{\"t\":\"info\",\"channel\":" + channel + ",\"name\":" + Quote(Environment.MachineName) + "}");
        }
        catch (Exception ex)
        {
            EmitError(ex.Message);
            return 1;
        }
        Thread acceptThread = new Thread(AcceptLoop);
        acceptThread.IsBackground = true;
        acceptThread.Start();
        Thread stdinThread = new Thread(StdinLoop);
        stdinThread.IsBackground = true;
        stdinThread.Start();
        while (!stopping) Thread.Sleep(200);
        return 0;
    }
}
