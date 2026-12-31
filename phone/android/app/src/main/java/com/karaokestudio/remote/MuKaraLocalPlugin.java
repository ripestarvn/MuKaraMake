// Local (no extra dependency) Capacitor plugin for the MuKaraMake Remote app:
// - discover(): UDP broadcast on the Wi-Fi to find the PC player (port 47832)
// - btDevices()/btConnect()/btSend()/btClose(): classic Bluetooth (RFCOMM) to the PC helper
package com.karaokestudio.remote;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.util.Base64;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(
    name = "MuKaraLocal",
    permissions = {
        @Permission(alias = "bt", strings = { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT }),
        @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class MuKaraLocalPlugin extends Plugin {

    private static final int DISCOVERY_PORT = 47832;
    /** Must match the UUID in electron/player-bt-helper.cs and electron/player-bt.cjs. */
    private static final String SERVICE_UUID = "8f2b6c1e-4a7d-4e9b-9c3a-5d6e7f8a9b0c";

    private final Object socketLock = new Object();
    private BluetoothSocket socket;

    /* ------------------------------------------------------------ Wi-Fi UDP */

    @PluginMethod
    public void discover(final PluginCall call) {
        final int timeout = Math.max(400, Math.min(5000, call.getInt("timeout", 1600)));
        new Thread(() -> {
            DatagramSocket sock = null;
            try {
                sock = new DatagramSocket();
                sock.setBroadcast(true);
                sock.setSoTimeout(350);
                byte[] req = "{\"t\":\"mk-discover\",\"v\":1}".getBytes("UTF-8");
                Set<String> targets = new LinkedHashSet<>();
                targets.add("255.255.255.255");
                try {
                    Enumeration<NetworkInterface> nis = NetworkInterface.getNetworkInterfaces();
                    while (nis != null && nis.hasMoreElements()) {
                        NetworkInterface ni = nis.nextElement();
                        if (!ni.isUp() || ni.isLoopback()) continue;
                        for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                            InetAddress broadcast = ia.getBroadcast();
                            if (broadcast != null) targets.add(broadcast.getHostAddress());
                        }
                    }
                } catch (Throwable ignored) {
                    // the global broadcast address is usually enough
                }
                Map<String, JSONObject> found = new LinkedHashMap<>();
                long end = System.currentTimeMillis() + timeout;
                long nextSend = 0;
                byte[] buf = new byte[2048];
                while (System.currentTimeMillis() < end) {
                    long now = System.currentTimeMillis();
                    if (now >= nextSend) {
                        nextSend = now + 600;
                        for (String target : targets) {
                            try {
                                sock.send(new DatagramPacket(req, req.length, InetAddress.getByName(target), DISCOVERY_PORT));
                            } catch (Throwable ignored) {
                                // try the next address
                            }
                        }
                    }
                    try {
                        DatagramPacket packet = new DatagramPacket(buf, buf.length);
                        sock.receive(packet);
                        String text = new String(packet.getData(), 0, packet.getLength(), "UTF-8");
                        JSONObject object = new JSONObject(text);
                        if (!"mk-device".equals(object.optString("t"))) continue;
                        object.put("address", packet.getAddress().getHostAddress());
                        found.put(object.optString("deviceId", packet.getAddress().getHostAddress()), object);
                    } catch (SocketTimeoutException ste) {
                        // keep waiting until the deadline
                    } catch (Throwable ignored) {
                        // ignore malformed packets
                    }
                }
                JSArray devices = new JSArray();
                for (JSONObject object : found.values()) devices.put(object);
                JSObject result = new JSObject();
                result.put("devices", devices);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Wi-Fi discovery failed: " + e.getMessage());
            } finally {
                if (sock != null) {
                    try {
                        sock.close();
                    } catch (Throwable ignored) {
                        // ignore
                    }
                }
            }
        }).start();
    }

    /* ---------------------------------------------------------- Bluetooth */

    private BluetoothAdapter adapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager != null ? manager.getAdapter() : null;
    }

    private boolean btPermitted() {
        return Build.VERSION.SDK_INT < 31 || getPermissionState("bt") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void btDevices(PluginCall call) {
        if (!btPermitted()) {
            requestPermissionForAlias("bt", call, "btDevicesPermission");
            return;
        }
        doBtDevices(call);
    }

    @PermissionCallback
    private void btDevicesPermission(PluginCall call) {
        if (!btPermitted()) {
            call.reject("Bluetooth permission was denied. Allow Nearby devices for MuKaraMake Remote.");
            return;
        }
        doBtDevices(call);
    }

    private void doBtDevices(final PluginCall call) {
        final BluetoothAdapter adapter = adapter();
        if (adapter == null) {
            call.reject("This phone has no Bluetooth.");
            return;
        }
        final boolean enabled = adapter.isEnabled();
        if (!enabled) {
            JSObject result = new JSObject();
            result.put("devices", new JSArray());
            result.put("enabled", false);
            call.resolve(result);
            return;
        }
        final int timeout = Math.max(1500, Math.min(15000, call.getInt("timeout", 6000)));
        new Thread(() -> {
            final Map<String, JSONObject> found = new LinkedHashMap<>();
            BroadcastReceiver receiver = null;
            try {
                Set<BluetoothDevice> bonded = adapter.getBondedDevices();
                if (bonded != null) {
                    for (BluetoothDevice device : bonded) addBtDevice(found, device, true);
                }
                notifyBtDevices(found);
                receiver = new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context context, Intent intent) {
                        if (!BluetoothDevice.ACTION_FOUND.equals(intent.getAction())) return;
                        BluetoothDevice device = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                        if (device != null && addBtDevice(found, device, false)) notifyBtDevices(found);
                    }
                };
                IntentFilter filter = new IntentFilter(BluetoothDevice.ACTION_FOUND);
                ContextCompat.registerReceiver(getContext(), receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
                try {
                    adapter.startDiscovery();
                } catch (Throwable ignored) {
                    // permission or radio problem: return the bonded devices
                }
                Thread.sleep(timeout);
                try {
                    adapter.cancelDiscovery();
                } catch (Throwable ignored) {
                    // ignore
                }
            } catch (Throwable ignored) {
                // return what we have
            } finally {
                if (receiver != null) {
                    try {
                        getContext().unregisterReceiver(receiver);
                    } catch (Throwable ignored) {
                        // ignore
                    }
                }
            }
            notifyBtDevices(found);
            JSArray devices = new JSArray();
            synchronized (found) {
                for (JSONObject object : found.values()) devices.put(object);
            }
            JSObject result = new JSObject();
            result.put("devices", devices);
            result.put("enabled", true);
            call.resolve(result);
        }).start();
    }

    private boolean addBtDevice(Map<String, JSONObject> found, BluetoothDevice device, boolean bonded) {
        try {
            String address = device.getAddress();
            if (address == null) return false;
            synchronized (found) {
                JSONObject existing = found.get(address);
                if (existing != null) {
                    if (bonded && !existing.optBoolean("bonded")) {
                        existing.put("bonded", true);
                        return true;
                    }
                    return false;
                }
                String name = null;
                try {
                    name = device.getName();
                } catch (Throwable ignored) {
                    // permission or stale device
                }
                JSONObject object = new JSONObject();
                object.put("name", name != null && name.length() > 0 ? name : address);
                object.put("address", address);
                object.put("bonded", bonded);
                found.put(address, object);
                return true;
            }
        } catch (Throwable e) {
            return false;
        }
    }

    private void notifyBtDevices(Map<String, JSONObject> found) {
        try {
            JSArray devices = new JSArray();
            synchronized (found) {
                for (JSONObject object : found.values()) devices.put(object);
            }
            JSObject data = new JSObject();
            data.put("devices", devices);
            notifyListeners("btDevices", data);
        } catch (Throwable ignored) {
            // ignore
        }
    }

    @PluginMethod
    public void btConnect(PluginCall call) {
        if (!btPermitted()) {
            requestPermissionForAlias("bt", call, "btConnectPermission");
            return;
        }
        doBtConnect(call);
    }

    @PermissionCallback
    private void btConnectPermission(PluginCall call) {
        if (!btPermitted()) {
            call.reject("Bluetooth permission was denied. Allow Nearby devices for MuKaraMake Remote.");
            return;
        }
        doBtConnect(call);
    }

    private void doBtConnect(final PluginCall call) {
        final String address = call.getString("address", "");
        final BluetoothAdapter adapter = adapter();
        if (adapter == null) {
            call.reject("This phone has no Bluetooth.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Bluetooth is off. Turn on Bluetooth on this phone.");
            return;
        }
        if (address == null || !BluetoothAdapter.checkBluetoothAddress(address)) {
            call.reject("Bad Bluetooth address.");
            return;
        }
        final BluetoothDevice device;
        try {
            device = adapter.getRemoteDevice(address);
        } catch (Throwable e) {
            call.reject("Bad Bluetooth device.");
            return;
        }
        new Thread(() -> {
            try {
                adapter.cancelDiscovery();
            } catch (Throwable ignored) {
                // ignore
            }
            closeSocket();
            BluetoothSocket sock = null;
            try {
                sock = device.createRfcommSocketToServiceRecord(UUID.fromString(SERVICE_UUID));
                sock.connect();
                synchronized (socketLock) {
                    socket = sock;
                }
                String name = address;
                try {
                    if (device.getName() != null) name = device.getName();
                } catch (Throwable ignored) {
                    // keep the address
                }
                JSObject result = new JSObject();
                result.put("ok", true);
                result.put("name", name);
                call.resolve(result);
                readLoop(sock);
            } catch (Throwable e) {
                if (sock != null) {
                    try {
                        sock.close();
                    } catch (Throwable ignored) {
                        // ignore
                    }
                }
                boolean bonded = false;
                try {
                    bonded = device.getBondState() == BluetoothDevice.BOND_BONDED;
                } catch (Throwable ignored) {
                    // ignore
                }
                if (!bonded) {
                    try {
                        device.createBond();
                    } catch (Throwable ignored) {
                        // ignore
                    }
                    call.reject("Pairing started. Confirm the pairing on this phone and on the PC, then tap the device again.");
                } else {
                    call.reject("Could not connect over Bluetooth: " + e.getMessage());
                }
            }
        }).start();
    }

    private void readLoop(BluetoothSocket sock) {
        byte[] buf = new byte[8192];
        String reason = "Bluetooth connection closed.";
        try {
            InputStream in = sock.getInputStream();
            while (true) {
                int n = in.read(buf);
                if (n <= 0) break;
                byte[] chunk = new byte[n];
                System.arraycopy(buf, 0, chunk, 0, n);
                JSObject data = new JSObject();
                data.put("b64", Base64.encodeToString(chunk, Base64.NO_WRAP));
                notifyListeners("btData", data);
            }
        } catch (Throwable e) {
            reason = e.getMessage() != null ? e.getMessage() : reason;
        }
        synchronized (socketLock) {
            if (socket == sock) socket = null;
        }
        try {
            sock.close();
        } catch (Throwable ignored) {
            // ignore
        }
        JSObject data = new JSObject();
        data.put("reason", reason);
        notifyListeners("btClosed", data);
    }

    @PluginMethod
    public void btSend(PluginCall call) {
        String b64 = call.getString("b64", "");
        if (b64 == null || b64.isEmpty()) {
            call.resolve();
            return;
        }
        try {
            byte[] bytes = Base64.decode(b64, Base64.NO_WRAP);
            synchronized (socketLock) {
                if (socket == null) {
                    call.reject("Bluetooth is not connected.");
                    return;
                }
                OutputStream out = socket.getOutputStream();
                out.write(bytes);
                out.flush();
            }
            call.resolve();
        } catch (Throwable e) {
            call.reject("Bluetooth send failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void btClose(PluginCall call) {
        closeSocket();
        call.resolve();
    }

    private void closeSocket() {
        BluetoothSocket old;
        synchronized (socketLock) {
            old = socket;
            socket = null;
        }
        if (old != null) {
            try {
                old.close();
            } catch (Throwable ignored) {
                // ignore
            }
        }
    }
}
