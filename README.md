# MuKaraMake

[Tiếng Việt](#tiếng-việt) | [English](#english)

---

## Tiếng Việt

Phần mềm làm phụ đề karaoke chạy trên PC (Electron + React + Canvas), mô phỏng quy trình của
Sayatoo SubtitleMaker 2: nạp nhạc, nạp ảnh/video nền, nhập lời, canh thời gian bằng tap sync,
xem trước hiệu ứng chạy chữ theo từng âm tiết, rồi xuất video hoặc SRT/LRC/TTML.

Toàn bộ xử lý diễn ra cục bộ trên máy — không upload file lên server nào.

### Chức năng

**Màn hình chào & thư viện dự án**
- Mở app là thấy **Welcome**: góc trên bên trái là các thao tác nhanh (tạo dự án mới, duyệt YouTube,
  nhập audio/video/lời, mở file project); bên phải là bong bóng **Come back 🐱?**, hai nút
  **Check update** / **Github** và đồng hồ lớn kèm ngày tháng.
- **Dự án đã lưu** nằm phía dưới dưới dạng thẻ bìa lớn, tên hiển thị dạng `Title - Artist`. Bìa mặc
  định là biểu tượng app (`public/brand/cover-light.png` / `cover-dark.png`); đổi bìa bằng nút 🖼 trên
  thẻ: chọn tệp ảnh, dán link YouTube để lấy bìa video, hoặc trả về bìa mặc định. Dự án nhập từ
  YouTube tự lấy bìa và ca sĩ/kênh từ video.
- **Dự án đã lưu**: `File → Save project` (hoặc `Ctrl+S`) ghi vào **thư viện trên máy** (IndexedDB), kèm
  nhạc, ảnh/video nền và bìa, nên mở lại là đầy đủ, không cần file ngoài. Bấm bìa để mở, nút **✕**
  để xoá khỏi máy.
- **Dự án chưa lưu**: bản nháp tự lưu (autosave) hiện thành thẻ riêng với **Restore** / **Discard**;
  dự án đang mở trong cửa sổ hiện thành thẻ riêng để quay lại bằng **Continue editing**.
- `File → Save a copy as .json…` vẫn xuất file project ra đĩa như trước.
- Xem lại màn hình chào bất cứ lúc nào bằng `File → Welcome / My projects`.

**Tải nhạc / video từ YouTube**
- `File → Browse YouTube…` (hoặc thẻ **Browse YouTube** ở màn hình chào) mở trình duyệt YouTube trong app:
  gõ từ khoá hoặc dán link video/playlist để tìm, xem trước ngay trong cửa sổ, rồi tải.
- Chọn **Audio** (MP3/M4A/WAV/OGG/OPUS/FLAC — dùng làm nhạc nền) hoặc **Video** (MP4/MKV/WEBM, chọn
  độ phân giải tới 4K — dùng làm nền động). Có thanh tiến độ, huỷ giữa chừng, và nút
  **Use as audio** / **Use as background video** để đưa file vừa tải vào project ngay.
- File tải về nằm trong thư mục **Downloads** của máy; nút **Open folder** mở đúng chỗ.
- Link dùng để tải được lưu tạm (40 lần tải gần nhất trong `%TEMP%\mukaramake-ytdlp-links.json` và
  trong dự án). Thumbnail của video (`i.ytimg.com/vi/<id>/hq720.jpg…`, lấy từ kết quả tìm kiếm của
  yt-dlp) được dùng làm bìa dự án, ảnh trong trình phát nhạc xem lời, ảnh nền khi mở dự án chưa có
  nền, và ảnh Rich Presence trên Discord.
- Tải xuống dùng **yt-dlp** có sẵn trên máy (bản cài bằng `pip install -U yt-dlp` hoặc `yt-dlp.exe` trên
  PATH). App tự dò; nếu không thấy sẽ có nút **Choose yt-dlp.exe…** để chỉ đường một lần (được ghi nhớ).
  Việc chuyển định dạng dùng ffmpeg đi kèm app (hoặc ffmpeg trên PATH).
- Chỉ bản desktop mới tải được; bản chạy trên trình duyệt hiển thị ghi chú và dùng **Import audio/video**.
- **Lời đồng bộ từ cộng đồng**: ngay trong trình duyệt YouTube, khung *Community synced lyrics* cho phép
  tìm lời đã căn thời gian từ **Unison** (kho của Better Lyrics), **Better Lyrics**, **BiniLyrics** và
  **LRCLIB** (chọn/bỏ từng nguồn bằng nút bấm; sửa được ô tên bài / ca sĩ trước khi tìm).
  Bấm một kết quả để mở màn xem trước. Có ba kiểu phát, đổi bằng nút ở thanh trên: **Video + lời**
  (video bên trái, lời bên phải; nền là khung hình video đang phát được làm mờ), **Phụ đề** (video phủ
  màn hình, ba dòng lời — trước, đang hát, sau — nằm dưới đáy) và **Trình phát nhạc** (nền bìa mờ, bìa +
  thanh tiến độ bên trái, tên bài và lời bên phải). Dòng đang hát được bôi sáng dần từng âm tiết như
  karaoke khi nguồn có thời gian từng từ; nguồn đồng bộ theo dòng thì cả dòng sáng lên cùng lúc. Bài của kênh
  *… - Topic* / art track tự mở kiểu trình phát nhạc. Ở hai kiểu có video, chọn được **Độ phân giải**
  (Tự động, 1080p, 720p, 480p, 360p). Nhạc và đồng hồ lấy thẳng từ trình phát YouTube đang phát (nút
  phát/tạm dừng, kéo thanh tiến độ, bấm vào dòng lời để nhảy tới; khi đổi độ phân giải, trình phát tải
  lại và phát tiếp từ vị trí cũ).
  Nút **Use these lyrics** nhập lời (kể cả thời gian từng từ nếu nguồn có) vào dự án. Lời Unison hiển thị
  ghi công *Lyrics from Unison · submitted by …* đúng yêu cầu của Unison.

**Nhập liệu**
- Nhạc nền: MP3, WAV, M4A, OGG, FLAC, AAC (giải mã bằng Web Audio, có waveform thật).
- Ảnh nền (JPG/PNG/WebP/GIF) hoặc video nền (MP4/WebM/MOV tuỳ codec trình duyệt hỗ trợ).
- Lời: dán trực tiếp, hoặc nhập file **SRT, LRC (kể cả enhanced LRC), KRC, TTML/DFXP/XML, KAS, TXT**.
- Lời dán tay (chữ trơn) chưa có giờ chỉ nằm trong bảng lời, chưa hiện trên timeline, bản xem trước
  và video cho tới khi được canh giờ (Record, Line tap, Word tap hoặc Auto spread).
- File **KAS** (project Sayatoo KaraTitleMaker2, JSON UTF-16LE): đọc cả lời theo từng âm tiết lẫn
  style, bố cục 2 hàng và 5 module hiệu ứng; xuất ngược lại giữ nguyên GUID để Sayatoo mở được.
- File **MIDI / KAR** (`.mid`, `.midi`, `.kar`): hộp thoại nhập hiện danh sách **kênh** kèm tên track
  và số nốt — chọn đúng kênh **melody/vocal**; nốt của kênh đó được vẽ đè lên dải sóng âm để bạn
  canh lời với nhạc, và có thể đổi kênh bất cứ lúc nào ở ô **Melody:** dưới timeline.
- **MIDI không tự phát tiếng**: file `.mid/.kar` chỉ để vẽ nốt và lấy lời, muốn nghe vẫn phải có file
  audio như trước. Ở bản desktop, hộp thoại nhập có thêm ô **“Render an audio track from the Windows
  soundfont (gm.dls)”**: app đọc soundfont General MIDI có sẵn trên Windows
  (`C:\Windows\System32\drivers\gm.dls`), tổng hợp toàn bộ kênh (đúng program của từng kênh, kênh 10
  dùng bộ trống GM) ra file WAV rồi nạp vào làm nhạc nền — vẫn là phát file audio chứ không phát MIDI.
  Soundfont không nằm trong bộ cài, chỉ đọc từ máy đang chạy; trình duyệt (bản dev) không có ô này.
- Lời nhúng trong file KAR được nhập luôn, **tự động xuống dòng** ở ranh giới từ khi câu quá dài
  (ngưỡng 42 ký tự), mỗi âm tiết giữ mốc thời gian riêng lấy từ sự kiện lyric của file.
- Văn bản trong file nhạc/lời được giải mã theo BOM → UTF-8 → Windows-1252, kèm bước sửa
  **mojibake** (“Tiáº¿ng Viá»‡t” → “Tiếng Việt”), nên lời tiếng Việt bị lưu bằng bảng mã cũ vẫn đọc được.
- Khi nhập SRT / LRC / TTML / KRC / TXT / MIDI, các dòng **tự luân phiên hàng 1 và hàng 2**
  (câu 1 hàng 1, câu 2 hàng 2, câu 3 hàng 1…) nên không phải bấm chuyển hàng thủ công; dòng nào
  chồng thời gian lên câu trước thì lấy hàng còn trống. Trộn 2 ca sĩ / hai bè thì dùng
  **Edit → Split overlapping lines into 2 rows** hoặc nút ở cột Row để chỉnh tay.
- Mở lại project `.mukara` (đã nhúng sẵn nhạc + ảnh/video nền); tệp `.karaoke.json` kiểu cũ vẫn mở được.
- **Tệp dự án `.mukara`**: mở bằng Notepad chỉ thấy chữ ngoằng ngoằng, không đọc được lời hay JSON bên
  trong. Đây không phải mã hoá: nội dung chỉ bị xáo trộn đơn giản (XOR với một khoá ngắn rồi ghi bằng
  bảng chữ tự xếp, dòng đầu là `KS1`) — app vẫn đọc và ghi lại bình thường.
- **Tự lưu (autosave)**: project, nhạc và nền được ghi vào IndexedDB mỗi 15 giây và ngay sau khi
  ngừng sửa ~2,5 giây; khi mở lại app, nếu có bản nháp chưa đóng, hộp thoại
  “Recover autosaved draft” hiện ra để **Restore** hoặc **Discard**.
- **Tệp lưu trên đĩa**: bản desktop còn ghi thêm tệp thật — bản nháp ở
  `saves\autosave.mukara` và mỗi lần `Ctrl+S` một tệp `saves\<tên bài>.mukara` — trong
  `%APPDATA%\MuKaraMake`, nên tắt máy mở lại vẫn còn. Cả hai dùng định dạng `.mukara` ở trên.
  `File → Open save folder` mở thư mục đó; `File → Open project file…` mở lại tệp đã lưu.
- **Giao diện**: `Settings (Ctrl+,) → Theme` đổi màu cả app (kể cả timeline và bố cục điện thoại).
  Có `Dark` và `Light` như cũ, thêm 5 kiểu sáng (`Soft glow`, `Cotton pink`, `Mint cream`,
  `Peach cream`, `Blue sky`) và 3 kiểu tối (`Coral night`, `Slate night`, `Midnight blue`).
  Lựa chọn được nhớ trên máy này.

**Canh thời gian**
- **Record** (theo bài hướng dẫn Sayatoo / Kara Title Maker 2): bấm nút 🎵 để chọn bản nhạc, bấm vào câu
  lời đầu tiên muốn bắt đầu, bấm **● Record** rồi nhấn `Space` mỗi khi nghe tới một từ để “nhả chữ” từ
  đó. Cuối câu ngân dài thì giữ `Space`, hát hết câu mới nhả ra — dòng được chốt giờ và tự chuyển sang
  câu kế tiếp. Bấm **■ Stop** (hoặc `Esc`) để dừng giữa chừng. Muốn canh lại một dòng đã có giờ, bấm vào
  dòng đó rồi bấm **● Record** (nhạc phát trước dòng 2,5 giây).
- **Line tap**: bấm `Enter` theo nhịp để đóng dấu thời điểm bắt đầu từng dòng.
- **Word tap**: canh từng âm tiết của dòng đang chọn.
- **Syllables**: tự chia dòng thành các âm tiết có mốc thời gian riêng.
- **Auto spread**: dàn đều toàn bộ lời theo độ dài bài nhạc.
- Kéo khối lời trên timeline để dời, kéo mép để cắt; sửa trực tiếp giờ start/end trong bảng lời.
- **Nháy đúp vào ô âm tiết** trên timeline để sửa chữ của âm tiết đó; thời gian các âm tiết trong dòng
  được chia lại theo chữ mới.
- Shift ±0.1s toàn bộ, xoá timing âm tiết, xoá dòng.

**AI đồng bộ lời tự động (chỉ bản PC)**
- `Tools → AI auto sync lyrics…` mở hộp thoại **AI auto sync lyrics**: bộ nhận dạng giọng nói (Whisper qua
  faster-whisper) chạy ngay trên máy, nghe bản nhạc đang mở và trả về thời gian của từng từ. Không có tệp nào bị
  tải lên mạng.
- Hai cách dùng:
  - **Paste lyrics to sync**: dán lời có sẵn (hoặc dùng lời đang có trong dự án), mỗi hàng một dòng. AI nghe nhạc,
    khớp từng từ trong lời với từ đã nghe (bỏ qua dấu câu, chấp nhận lệch dấu thanh kiểu “ngã/ngả”) rồi đặt thời
    gian cho từng âm tiết; từ nào AI nghe sót thì được chia thời gian theo các từ kế bên.
  - **Audio → text**: khi chưa có lời, AI tự viết lời kèm thời gian từng từ; dòng được ngắt theo khoảng nghỉ, dấu câu
    và độ dài (tối đa khoảng 42 ký tự).
- Ngôn ngữ mặc định là **Tiếng Việt** (`vi`), có thêm English và Tự nhận diện ngôn ngữ. Chọn mô hình trong hộp thoại:
  Tiny, Base, Small, Medium, Large v3 — mô hình đã có trên máy được ghi *installed*, mô hình khác sẽ tải về trong lần
  dùng đầu. Có thanh tiến độ, nút Cancel, xem trước kết quả (thời gian + lời, tỉ lệ từ khớp) rồi **Apply to project**
  để thay lời hiện tại.
- App tự tìm bộ nhận dạng: `faster-whisper-xxl.exe` của **Subtitle Edit** (Whisper) theo đường dẫn mặc định
  `%APPDATA%\Subtitle Edit\Whisper\Purfview-Whisper-Faster\`, rồi tới `faster-whisper-xxl` /
  `whisper-ctranslate2` trên PATH; nút **Choose engine…** cho chỉ đường một lần (ghi nhớ trong
  `%APPDATA%\MuKaraMake\autosync.json`). Mô hình được lấy từ thư mục `_models` cạnh bộ nhận dạng hoặc từ cache
  Hugging Face (`~\.cache\huggingface\hub`).
- Bản web và điện thoại không chạy được bộ nhận dạng cục bộ nên mục này chỉ dùng trong app desktop.

**Thông tin bài hát & Structure**
- `Tools → Song info & structure…` mở thẻ thông tin bài hát vẽ ở đầu video: bật/tắt, tên bài, ca sĩ,
  nhà sản xuất, ngôn ngữ, ảnh bìa, thời gian hiện/ẩn, và dòng **Structure** ở góc dưới trái.
- **Structure** là danh sách các đoạn của bài theo thứ tự: Intro, Verse, Pre-Chorus, Chorus,
  Post-Chorus, Hook, Refrain, Bridge, Instrumental, Outro — mỗi đoạn có ảnh tag và thời gian
  start/end. Dòng chữ trên thẻ ghi các đoạn theo thời gian, ví dụ `Structure: Intro – Verse – Chorus`.
- Trên timeline có **thanh Structure** (khối hồng có ảnh tag + tên đoạn, giữa sóng âm và các dòng lời):
  kéo giữa khối để dời cả đoạn, kéo mép để đổi thời gian bắt đầu/kết thúc. Thanh này chỉ dùng để
  chỉnh, không xuất vào video.

**Hiển thị (khớp thông số kiểu Sayatoo)**
- Preset khung hình 1920×1080, 1280×720, 4K, vuông, dọc.
- Font, cỡ chữ, độ đậm, chữ nghiêng (italic), màu chữ, **màu chạy karaoke**, viền (stroke),
  bóng đổ (shadow), quầng sáng neon (glow).
- Vị trí X/Y, canh trái/giữa/phải, khoảng cách 2 hàng, hiện dòng kế tiếp (thu nhỏ + mờ).
- **Màu riêng cho từng ca sĩ**: mỗi hàng lyric có tên ca sĩ và bộ màu chữ / màu chạy / màu viền /
  màu quầng sáng riêng (hàng nào không đặt thì dùng màu chung); màu này đi theo cả bản xem trước,
  video và file ASS/SRT.
- **Kiểu nhanh (Quick looks)**: hai kiểu mẫu lấy từ video karaoke tham khảo — *Neon hồng + xanh lá*
  (chữ đứng, viền xanh lá, quầng hồng tím) và *Pastel xanh + hồng* (chữ nghiêng, hàng 1 viền
  xanh, hàng 2 viền hồng, quầng cùng màu hàng). Bấm **Apply** để đặt màu, viền, quầng, cỡ chữ và
  vị trí 2 hàng.
- **Karaoke tiếng Nhật**: hai kiểu nhanh mới — *Tiếng Nhật · viền xanh lá* (chữ trắng, viền xanh lá
  chạy theo lời, furigana trên chữ Hán, hai hàng lệch; dòng kế tiếp hiện đủ màu) và *Tiếng Nhật · kèm
  romaji* (dòng romaji lớn chạy karaoke, dòng tiếng Nhật nhỏ giãn đều phía trên). Gõ cách đọc ngay sau
  chữ Hán: `死(し)にたい` hoặc `{死|し}にたい` (chỉ kana trong ngoặc mới tính là cách đọc). Chữ Hán
  chưa gõ cách đọc được app tự đọc bằng bộ phân tích tiếng Nhật Kuromoji chạy offline trong máy (không
  gửi đi đâu), nên dòng romaji không còn sót chữ Hán; cách đọc bạn gõ tay luôn được ưu tiên. Romaji tự
  tạo từ kana và cách đọc; thêm dấu cách để ngắt từ. Trong thẻ **Text → Japanese karaoke** có bật/tắt
  furigana, cỡ furigana, bật/tắt dòng romaji, cỡ dòng tiếng Nhật nhỏ và kiểu chạy chữ (tô màu chữ hoặc
  đổi màu viền). Phần cách đọc trong ngoặc được bỏ khỏi SRT/LRC/ASS/TTML/KAS khi xuất.
- **Kiểu từ bài hướng dẫn (Guide looks)**: bốn kiểu mẫu viết theo loạt bài làm karaoke bằng
  Kara Title Maker 2 / Sayatoo và Corel Video Studio, đối chiếu với bản KaraTitleMaker2 cài sẵn và
  các file `.kas` mẫu do app gốc ghi ra — *Mặc định Kara Title Maker* (Segoe UI 64, chữ trắng, chữ
  chạy `#2f7bff` → `#8fd0ff`, viền đen 3 px, bóng đổ xuống 12 px, hàng 1 trái 123/780, hàng 2 phải
  1797/924), *Song ca nam · nữ* (hàng nam chữ chạy xanh `#0000ff`, hàng nữ chữ chạy đỏ `#ff0000`),
  *Chữ chạy xanh, viền đỏ* (theo mẫu gốc: Microsoft Sans Serif 64, viền đỏ 2 px, bóng 45°, hai hàng
  lệch 128/1792) và *Vùng an toàn Corel* (màu mặc định, chừa lề dưới cho tiêu đề, logo).
  Bấm **Sync from sources** để app đọc lại bốn bài viết nguồn
  (chiaseall.com và chiasekinhnghiemdotcom.blogspot.com) và báo bài nào còn đọc được, bài nào đã sửa.
  Kiểu mẫu nằm sẵn trong app nên dùng được khi không có mạng; lúc đồng bộ app chỉ đọc bài, không gửi
  dữ liệu lên. Bản PC đọc bài qua tiến trình chính của Electron, không vướng CORS.
- Hiệu ứng: sweep (chạy mượt), per word (nhảy từng chữ), fade in/out, roll, zoom, làm tối nền.
- **Dòng kế tiếp**: dòng mờ chỉ hiện trong khoảng trống giữa hai dòng trên cùng một hàng. Đầu bài,
  hàng để trống hoàn toàn cho đến lúc dòng lời bắt đầu hiện (mặc định trước chữ đầu 5 giây).
- **Piano roll / MIDI**: thay cho thẻ kênh cũ, nốt rơi kiểu video piano cho mọi kênh đang bật, có
  bật/tắt, khung đặt, độ mờ và màu trong panel Style / Settings; có thể xuất vào video.

**Tách vocal / nhạc đệm (chỉ bản PC)**
- `Tools → Separate vocals / instrumental…` tách bài đang mở thành **Vocals** và **Instrumental**
  (MP3 320 kbps), rồi dùng ngay một file làm nhạc nền bằng nút trong hộp thoại.
- **Ultimate Vocal Remover 6**: app tự tìm `UVR_CLI.exe` của bản UVR 6 đã cài trên máy
  (`%LOCALAPPDATA%\Programs\Ultimate Vocal Remover 6\`), lấy danh sách model từ chính UVR 6
  (VR Arc, MDX-Net, Demucs…) và gọi UVR 6 tách. Có nút **Choose UVR_CLI.exe…** nếu cài chỗ khác
  (đường dẫn được ghi nhớ trong `%APPDATA%\MuKaraMake\stems.json`).
- **Built-in MDX-Net**: các model MDX-Net cổ điển chạy ngay trong app bằng `onnxruntime-node`,
  không cần UVR.
- File kết quả được lưu vào thư mục Downloads theo tên `<tên bài> (Vocals).mp3` /
  `<tên bài> (Instrumental).mp3`. Có thanh tiến độ và nút Cancel.

**Xuất**
- **Video**: `File → Render video…` mở cửa sổ **Export video** để chọn:
  - Độ phân giải: 480p, 720p (HD), 1080p (Full HD), 1440p (2K), 2160p (4K).
  - Tốc độ khung hình: 24, 25, 30, 50, 60 fps.
  - Đuôi tệp: MP4, MOV, MKV (H.264 + AAC) hoặc WebM (VP9 + Opus).
  
  Bấm **Export** rồi chọn nơi lưu; cửa sổ đó thay bằng cửa sổ chờ có **phần trăm đã xuất**, **thanh
  tiến trình**, **thời gian còn lại** ước tính và nút Cancel. Trên bản desktop, từng khung hình được
  vẽ ở đúng độ phân giải đã chọn rồi đẩy thẳng vào **ffmpeg** — không ghi màn hình, không rơi khung,
  chạy được cả khi cửa sổ ở nền. Khi xuất, app gửi tối đa 4 khung hình cùng lúc vào ffmpeg, tua sẵn
  video nền cho khung kế tiếp và tạm dừng bản xem trước để đỡ tốn máy — nhanh hơn mà vẫn giữ nguyên
  độ phân giải, fps, codec và chất lượng. Bản web (dev) vẫn dùng MediaRecorder thời gian thực và ra
  WebM/MP4 tuỳ codec.
- **SRT**, **SRT (styled)** (`<font color face>` + `<b>`), **LRC**, **KRC** (karaoke Kugou, từng âm
  tiết), **ASS** (Aegisub, có `\k` từng âm tiết, `\pos`/`\an` theo 2 hàng và style riêng từng ca
  sĩ), **TTML** (có `<span>` cho từng âm tiết khi đã canh word).
- **KAS** (project Sayatoo KaraTitleMaker2, UTF-16LE): xuất đúng `rows`/`element` theo mili-giây và
  giữ nguyên 5 GUID module (Fill, Signals, Mask, Zoom, CrossFade) nên file mở lại được trong Sayatoo.
- **PNG** khung hình hiện tại.
- **Project .mukara** (tệp riêng của app, mở bằng Notepad chỉ thấy chữ ngoằng ngoằng).

### Chạy bản web (dev)

```bash
npm install
npm run web          # http://127.0.0.1:3000
npm run build        # build tĩnh vào dist/
```

### Chạy như ứng dụng desktop (PC)

```bash
npm install
npm run build
npm run electron                    # mở cửa sổ app
```

Chế độ dev có hot reload (đọc thẳng mã nguồn, không cần build):

```bash
npm run electron:dev
```

**Lối tắt chạy thẳng từ mã nguồn:** nháy đúp `MuKaraMake Dev.lnk` trong thư mục dự án. Lối tắt gọi
`MuKaraMake Dev.vbs` → `scripts/dev.mjs`: Vite phục vụ `src/` ngay trên 127.0.0.1 và Electron mở cửa sổ
với đầy đủ Rich Presence, yt-dlp, ffmpeg — không cần `npm run build` mỗi lần test. Cần chạy
`npm install` một lần đầu. Đóng cửa sổ là cả hai dừng; log nằm ở `%TEMP%\mukaramake-dev.log`. Tạo lại
lối tắt bằng `powershell -File scripts/make-shortcut.ps1`.

Đóng gói bản portable cho Windows:

```bash
npm run dist:win
```

### Trình phát Karaoke (mở app là vào trình phát, bản PC)

Mở app lên là màn hình **Connect to your device** với mã 5 ký tự. Bấm **Continue to songs →** (hoặc Enter)
để vào thư viện bài hát; nút **Editor** đưa về trình soạn thảo (trong editor, `File → Karaoke player` mở lại).

- **Thư viện bài hát**: thư mục `Tài liệu\MuKaraMake Player` (mỗi bài là một thư mục, có `Infosong.txt`,
audio, lời `.lrc/.srt/.krc/.ttml`, ảnh bìa, ảnh/video nền). App tự cấp **ID 6 số** (000001, 000002…) cho
bài mới và ghi lại vào `Infosong.txt` + `index.json`. Thêm bài bằng **+ Add song** (từ thư mục hoặc từ các
tệp bài hát) hoặc tab **Search on YouTube** (cần yt-dlp; tải audio + ảnh bìa, tự tìm lời đồng bộ nếu có).
Lưới bài hát giống Karaoke Platinum: ảnh bìa, ID góc trái, biểu tượng audio/MIDI, nhãn 18+, tên bài, ca sĩ.
Di chuột lên bìa để **+ Queue**, **Edit** (sửa tên/ca sĩ) hoặc **Remove** (chuyển vào Thùng rác).
- **Nhập ID bài**: gõ 6 chữ số rồi Enter để phát; ESC quay lại.
- **Màn hình hát**: lời 2 dòng (dòng đang hát chuyển màu xanh, dòng kế tiếp hiện mờ), ảnh/video nền,
`NEXT SONG: 000005 | 000004` ở góc trên bên trái, hàng điều khiển dưới cùng (Play/Pause, tua, âm lượng,
chọn Full/Instrumental/Vocals, micro, Queue, toàn màn hình). Hết bài sẽ tự chạy bài kế tiếp trong hàng chờ.
Phím: `Space` phát/tạm dừng, `Esc` về thư viện, `Shift` + `←/→` tua 5 giây.
- **Điện thoại**: PC mở một máy chủ nhỏ HTTPS trong mạng LAN (cổng 8443, tự tăng nếu trùng). Trên điện thoại
cùng Wi-Fi, mở địa chỉ hiện trên màn hình Connect (ví dụ `https://192.168.1.20:8443`) rồi nhập mã 5 ký tự.
Lần đầu trình duyệt báo chứng chỉ tự ký — chọn **Advanced → Proceed**. Điện thoại thành remote: xem bài đang
phát, play/pause, tua, âm lượng, đổi track, chọn bài/phát ngay, thêm vào hàng chờ (Up next), và bật
**Use this phone as microphone** (thu giọng điện thoại, truyền qua LAN về PC; PC chọn `Mic: off / PC / phone`
và chỉnh âm lượng micro trên thanh điều khiển — nên dùng tai nghe cho PC để tránh hồi âm).
Nếu điện thoại không mở được địa chỉ, hãy cho phép ứng dụng trong Windows Firewall (mạng riêng) và kiểm tra
điện thoại có cùng mạng Wi-Fi không.
- **App điện thoại riêng — MuKaraMake Remote (`phone/`)**: app Android riêng (appId
`com.karaokestudio.remote`), không dùng chung project Android với bản studio (`android/` và
`capacitor.config.json` ở thư mục gốc giữ nguyên). Màn hình Connect trên PC hiện tên máy dạng `PC-XXXXXX`
(lưu cố định trong dữ liệu app) và mã 5 **chữ số**; app điện thoại có tên riêng dạng `MOBILE-XXXXXX`.
Hai máy thấy tên của nhau sau khi ghép. Hai kiểu kết nối:
  - **Wi-Fi**: điện thoại và PC dùng chung một mạng Wi-Fi. App tự dò PC trong mạng (UDP cổng 47832) và
  hiện trong **Existing equipment** (cũng nhập tay được địa chỉ IP của PC, cổng mặc định 8080). PC mở thêm
  máy chủ HTTP + WebSocket cổng 8080 (tự tăng nếu trùng) cho app, không cần chứng chỉ.
  - **Bluetooth**: trên PC, app tự biên dịch một trợ lý nhỏ (C# dùng .NET Framework có sẵn của Windows) mở
  dịch vụ RFCOMM và đăng ký SDP; không cần cài thêm gì. Trên điện thoại, chọn tab **Bluetooth**, bấm **Find
  Bluetooth devices**, chọn PC (tên máy Windows). Lần đầu hai máy hỏi ghép cặp (ghép trên PC trong Windows
  Settings nếu cần); sau khi ghép, Bluetooth truyền được cả điều khiển, chọn bài và micro như Wi-Fi (PC phải
  có Bluetooth và đang bật).
  - Màn hình điện thoại theo mẫu: **Existing equipment** (chọn Wi-Fi/Bluetooth) → **Enter connection code**
  (bàn phím số) → tab **Search on YouTube** (tìm bằng yt-dlp trên PC, chạm bài để tải về PC và phát ngay) /
  **device directory** (nhập ID 6 số bằng bàn phím) → **Playlist** (đang phát, hàng chờ, play/pause, tua,
  âm lượng) → **connect microphone** (thu giọng điện thoại, vẫn chạy khi quay lại nhập mã bài).
  Build APK: `cd phone && npm install && npm run apk` (hoặc `npm run phone:apk` ở thư mục gốc); cần JDK 21 và
  Android SDK. APK ở `phone/android/app/build/outputs/apk/debug/app-debug.apk`.
- **Tính điểm & MIDI**: bấm **MIDI & score** trên thanh điều khiển khi đang hát. App đọc file MIDI của bài
(`.mid`/`.kar`; thêm bằng nút **Add MIDI file…** hoặc để file MIDI trong thư mục bài), hiện các kênh MIDI để
chọn kênh làm giai điệu chuẩn, và chọn lời lấy từ file MIDI (nếu MIDI có lời karaoke) hay từ file lời của bài.
  - **Tạo MIDI từ vocal bằng GAME**: trong bảng đó chọn model GAME **Small** (46 MB), **Medium** (180 MB) hoặc
  **Large** (362 MB) để cài (tải từ trang release `openvpi/GAME`, lưu vào thư mục dữ liệu app; có thể đổi model
  đang dùng hoặc xoá), rồi bấm **Create MIDI from vocals**: app chuyển file **Vocals** của bài thành `Midi.mid`
  (ghi vào `Infosong.txt` mục `Midi:`). Lần chạy đầu cần tải model về máy; sau đó chạy hoàn toàn trên máy này.
  - **Cách tính điểm**: khi hát, app so cao độ giọng (từ micro PC hoặc micro điện thoại) với cao độ nốt chuẩn
  của kênh MIDI đã chọn, tự dịch quãng tám cho vừa giọng người hát. Nốt đúng (lệch ≤ 0.85 cung) tính 1 điểm,
  gần đúng (≤ 1.75 cung) tính nửa điểm; điểm là tổng có trọng số theo độ dài nốt, thang 0–100. Trong lúc hát
  có thước cao độ cuộn, điểm trực tiếp và combo; hết bài hiện bảng điểm (hạng S/A/B/C/D/E, sao, số nốt
  đúng/gần/sai) và lưu điểm cao nhất theo từng bài (tự chuyển bài kế tiếp sau 10 giây nếu có hàng chờ).
  Cần bật micro (`Mic: PC` hoặc `Mic: phone`) mới tính điểm. Bài chưa có MIDI thì chưa tính điểm.
  - **Đo độ trễ mic**: khi đang bật mic, bấm nút `Delay` trên thanh phát rồi bấm **Start test**. Hát theo dãy nốt
  **Do Re Mi Fa Sol La Si Do** khi từng ô sáng lên. App so lúc nốt hiện trên màn hình với lúc tiếng hát đến PC,
  rồi hiện độ trễ trung bình (ví dụ `0.50 s`). Khi tính điểm, app trừ độ trễ này vào thời gian bài hát, nên
  tiếng hát từ mic điện thoại đến muộn vẫn khớp đúng nốt. Độ trễ được lưu trên máy; bấm **Reset to 0** để xoá.

### Discord Rich Presence (bản PC và bản web)

- Khi Discord đang mở, hồ sơ Discord hiện **MuKaraMake** cùng bài đang làm: tên bài, ca sĩ và thời gian
  phát. Màn hình chào hiện *At the welcome screen*. App chỉ nói chuyện với Discord trên máy này, không
  gửi gì lên mạng.
- Tên bài và ca sĩ lấy từ thẻ **Song info & structure** (`Tools → Song info & structure…`). Nếu chưa ghi
  tên bài, hồ sơ hiện tên dự án; chưa ghi ca sĩ thì hiện *Making karaoke lyrics*.
- Ảnh: hồ sơ dùng thumbnail video YouTube của bài đã tải (`i.ytimg.com/vi/<id>/hq720.jpg…`), hoặc
  ảnh bìa dự án khi bìa là link https công khai. Tắt bằng `Settings → General → Discord`. Khi tắt,
  hoặc khi bìa là ảnh chọn từ máy, hồ sơ hiện ảnh nốt nhạc theo nền app (`nenden` cho nền tối,
  `nentrang` cho nền sáng).
- Khi bài có link YouTube, hồ sơ có thêm nút **Watch on YouTube** (giống cách PreMiD làm).
- Bản web: chạy `npm run web` rồi mở http://127.0.0.1:3000 — server dev chuyển tiếp trạng thái sang
  Discord. Bản build tĩnh không có phần này.
- Ảnh nốt nhạc nằm trong **Rich Presence → Art Assets** của ứng dụng trên Discord Developer Portal.

### Quy trình làm một bài (5 bước)

1. **File → Import audio** chọn file nhạc, hoặc **Browse YouTube** để tải bài hát về máy rồi bấm
   **Use as audio**.
2. **File → Import lyrics** (SRT/LRC/KRC/TTML/KAS/**MID|KAR**) hoặc **Paste** dán lời; nếu chỉ có chữ
   trơn thì bật “Spread across the audio” để chia giờ đều, hoặc để trống rồi canh giờ ở bước 3. Với
   .mid/.kar: chọn kênh melody trong hộp thoại, rồi canh giờ lời theo các nốt đã vẽ trên dải sóng.
3. Bấm vào câu lời đầu tiên, rồi bấm **● Record** (thanh Timeline, mục Sync): nhạc phát từ vị trí phát
   hiện tại. Nghe đến từ nào thì nhấn `Space` để nhả chữ từ đó; đến từ cuối câu thì giữ `Space`, hát hết
   câu mới nhả ra. Dòng được chốt giờ và tự chuyển sang câu kế tiếp; hết bài thì Record tự dừng. Muốn
   canh lại câu nào, bấm câu đó rồi bấm **● Record** lần nữa. Nếu bài có 2 ca sĩ / hai bè chồng nhau,
   dùng **Edit → Split overlapping lines into 2 rows** sau khi canh xong.
4. Nếu chỉ cần canh theo dòng hoặc theo âm tiết: bật **Line tap** / **Word tap** rồi bấm `Enter` (bấm
   **Syllables** trước để tách dòng thành từng từ). Nháy đúp ô âm tiết để sửa chữ; tinh chỉnh
   màu/viền/bóng ở panel bên phải.
5. **File → Render video** → chọn độ phân giải, fps, đuôi tệp → **Export**. Có thể thêm thẻ thông tin
   bài hát và các đoạn Structure trước khi xuất.

Không cần bấm lưu giữa chừng: bản nháp được tự lưu liên tục. Nếu app treo hoặc bị đóng nhầm,
mở lại là thấy hộp thoại khôi phục; chọn **Discard draft** thì bản nháp bị xoá hẳn.

### Phím tắt

| Phím | Tác dụng |
| --- | --- |
| `Space` | Phát / tạm dừng; khi đang **Record**: nhả từ kế tiếp, giữ ở cuối câu |
| `Esc` | Dừng **Record** giữa chừng |
| `Enter` | Đóng dấu tap (Line tap / Word tap) |
| `←` / `→` | Tua 1 giây (`Shift` = 5 giây) |
| `Del` | Xoá dòng đang chọn |
| `Ctrl` + `S` | Lưu project |
| `Ctrl` + `N` | Tạo project mới |
| `Ctrl` + `,` | Mở Settings |
| Cuộn chuột trên timeline | Zoom (giữ `Shift` để zoom quanh con trỏ) |

### Cấu trúc mã nguồn

```
src/
  App.tsx                 điều phối toàn bộ ứng dụng
  types.ts                kiểu dữ liệu + style mặc định
  components/Welcome.tsx  màn hình chào: thao tác nhanh + dự án đã lưu / chưa lưu
  components/YouTubeDialog.tsx  duyệt YouTube, xem trước, tải audio/video, tìm lời cộng đồng
  components/LyricsPreview.tsx   màn xem trước lời đồng bộ trên trình phát YouTube
  lib/lyricsSources.ts          nguồn lời: Unison, Better Lyrics, BiniLyrics, LRCLIB
  lib/styleSources.ts           kiểu mẫu từ bài hướng dẫn + đồng bộ (đọc) bốn bài viết nguồn
  lib/projectFile.ts            ghi/đọc tệp dự án .mukara: xáo trộn chữ đơn giản (không phải mã hoá), vẫn đọc được tệp .karaoke.json cũ
  components/AutoSyncDialog.tsx AI đồng bộ lời tự động: dán lời để khớp hoặc chuyển âm thanh thành lời
  components/StemDialog.tsx     tách vocal/nhạc đệm: model UVR 6 + MDX-Net
  components/SongInfoDialog.tsx thẻ thông tin bài hát + các đoạn Structure
  components/WordEditDialog.tsx sửa chữ của một âm tiết
  components/ExportVideoDialog.tsx chọn độ phân giải/fps/đuôi tệp, cửa sổ chờ xuất
  lib/audioEngine.ts      phát nhạc, đo waveform, xuất audio track cho recorder
  lib/library.ts          thư viện dự án trên máy (IndexedDB: bản đã lưu + media nhúng)
  lib/ytdlp.ts            kiểu dữ liệu + cầu nối tới yt-dlp trong Electron
  lib/stems.ts            kiểu dữ liệu + cầu nối tách vocal trong Electron
  lib/autoSync.ts         AI đồng bộ lời: kiểu dữ liệu, cầu nối Electron, khớp từ nghe được với lời, tách dòng
  lib/renderer.ts         render khung hình karaoke lên canvas
  lib/songInfo.ts         vẽ thẻ thông tin bài hát, ảnh tag Structure
  lib/midiOverlays.ts     piano roll nốt rơi + đường hướng dẫn cao độ
  lib/parsers.ts          đọc SRT / LRC / KRC / TTML / TXT
  lib/midi.ts             đọc .mid/.kar: kênh + nốt melody, lời KAR tự xuống dòng, sửa mã hoá
  lib/dls.ts              đọc soundfont gm.dls của Windows (instrument, sample, loop)
  lib/midiAudio.ts        render MIDI ra WAV bằng soundfont Windows (synth offline + ghi WAV)
  lib/exporters.ts        ghi SRT / LRC / KRC / TTML / ASS
  lib/kas.ts              đọc / ghi .kas (Sayatoo): UTF-16LE, style, 5 GUID module
  lib/autosave.ts         lưu nháp tự động + khôi phục (IndexedDB, fallback localStorage)
  lib/videoExport.ts      ghi video thời gian thực (MediaRecorder) + xuất PNG
  lib/ffmpegExport.ts     render offline: vẽ từng khung, đẩy raw RGBA sang ffmpeg (desktop)
  components/             MenuBar, Preview, LyricList, Inspector, Timeline, Transport
public/tags/              ảnh tag cho các đoạn Structure (intro, verse, chorus…)
electron/main.cjs         vỏ Electron, IPC render/stems, ffmpeg, gm.dls, UVR 6, YouTube bằng yt-dlp
electron/preload.cjs      cầu contextBridge cho render, stems, soundfont và yt-dlp
```

### Bản Android (điện thoại)

App được gói bằng **Capacitor** (`android/`), dùng chung mã giao diện với bản PC.

```bash
npm install
npm run android:apk     # build web + sync + gradlew assembleDebug
```

APK nằm ở `android/app/build/outputs/apk/debug/app-debug.apk`. Cần JDK 21 và Android SDK
(`ANDROID_HOME` trỏ tới thư mục SDK, `compileSdk 37`, `build-tools 37.0.0`).

**Giao diện điện thoại**: dưới 860px, app chuyển sang một cột và có thanh tab dưới cùng —
**Lyrics / Preview / Style / Timeline**; nút và ô nhập lớn hơn cho ngón tay, menu xổ toàn chiều ngang,
hộp thoại trượt từ đáy, chừa vùng an toàn cho tai thỏ và thanh điều hướng.

**Khác bản PC**: bản điện thoại không có yt-dlp, ffmpeg, tách vocal (UVR) và soundfont Windows.
Video được ghi thời gian thực (MediaRecorder) và tệp xuất ra (SRT/LRC/KRC/KAS/ASS/TTML/PNG/MP4)
được ghi vào bộ nhớ tạm rồi mở bảng chia sẻ của Android để lưu vào Downloads.

### Đóng gói thành file .exe cho Windows

```bash
npm install
npm run dist:win
```

Kết quả: `release/MuKaraMake-<phiên bản>.exe` — một file chạy trực tiếp (portable, không cần cài
đặt). Bản chưa ký số nên lần đầu Windows SmartScreen có thể hiện “More info → Run anyway”.
Thư mục `release/win-unpacked/` chứa bản đã giải nén nếu muốn chạy nhanh hơn hoặc copy đi nơi khác.

### Ghi chú kỹ thuật

- Bản desktop render bằng **ffmpeg** (`ffmpeg-static`, binary ~80 MB đi kèm, giải nén ra
  `app.asar.unpacked`): mỗi khung được vẽ ở đúng thời điểm rồi gửi dưới dạng raw RGBA, ffmpeg mã
  hoá H.264 `-preset veryfast -crf 18` + AAC (MP4/MOV/MKV) hoặc VP9 + Opus (WebM). Không phụ thuộc
  tốc độ ghi màn hình, 1080p30 đo được ~9 ms/khung ở phía renderer. Bản chạy trên trình duyệt
  (không có Electron) vẫn dùng MediaRecorder thời gian thực.
- Khi xuất video, renderer gửi tối đa 4 khung hình cùng lúc vào ffmpeg (4 khung ở 1080p, 3 khung ở
  4K), tua sẵn video nền cho khung kế tiếp trong lúc khung hiện tại đang được vẽ, báo tiến trình tối
  đa 20 lần/giây và tạm dừng bản xem trước. Tham số ffmpeg (codec, CRF, preset, fps) không đổi nên
  chất lượng video giữ nguyên.
- Độ phân giải xuất được vẽ bằng cách nhân tỉ lệ khung hình gốc (480p → 3840×2160), nên bố cục,
  cỡ chữ và vị trí giữ nguyên so với bản xem trước.
- Video nền được tua đúng khung khi render offline; nếu file nền không seek được, khung đó dùng
  hình đang có (tối đa chờ 0,5 s mỗi lần tua).
- Định dạng MP4 chỉ khả dụng khi codec được hỗ trợ (Chromium mới hỗ trợ H.264/MP4 trong
  MediaRecorder); nếu không, app tự chuyển sang WebM.
- Ảnh/video nền được nhúng vào project để mở lại đầy đủ; video rất lớn (>60 MB) chỉ được lưu
  đường dẫn tạm trong phiên làm việc, không nhúng vào file project.
- Autosave lưu vào IndexedDB (dữ liệu nhạc/nền có thể vài chục MB, vượt hạn mức localStorage);
  nếu IndexedDB không dùng được thì chỉ phần lời + style được giữ trong localStorage. Bản nháp
  chỉ có một bản mới nhất, bị xoá khi chọn Discard hoặc khi tạo project mới.
- Màu/tên ca sĩ của từng hàng nằm trong `style.rows` nên được lưu vào project và dùng cho bản
  xem trước, ASS và SRT styled. File `.kas` không có khái niệm ca sĩ riêng nên khi xuất KAS chỉ
  giữ vị trí/canh lề của 2 hàng.
- `.kas` là JSON của Sayatoo lưu bằng UTF-16LE (BOM `FF FE`), thời gian tính bằng mili-giây,
  màu là số ARGB 32-bit. File nhập vào được giữ nguyên `modules`, `project_setting` và mọi khoá
  style lạ; khi xuất chỉ ghi đè những khoá có thể chỉnh trong app. Sayatoo không có GUID cho hiệu
  ứng Roll nên Roll được ghi thành cross-fade, và các stop màu thứ hai của viền được giữ nguyên.
- Thư viện dự án và bản nháp dùng hai IndexedDB riêng; bản nháp chỉ có một bản mới nhất và bị xoá khi
  lưu dự án, khi Discard hoặc khi tạo project mới. Tên/đường dẫn yt-dlp đã chọn lưu trong
  `%APPDATA%/MuKaraMake/ytdlp.json`; đường dẫn `UVR_CLI.exe` lưu trong `stems.json` cùng thư mục.
- Tìm kiếm YouTube dùng `yt-dlp "ytsearch…" --dump-json`; tải xuống dùng `-x --audio-format …` cho audio
  và `bv*+ba --merge-output-format` cho video, file tạm được đặt tên riêng để tìm lại chính xác sau khi
  yt-dlp ghép/đổi định dạng.
- Tách bằng **UVR 6**: app chạy `UVR_CLI.exe list-models` để lấy model rồi
  `UVR_CLI.exe separate --method <method> --model <tên> --defaults --format MP3 --set mp3_bit_set=320k --output <thư mục tạm> <file>`,
  sau đó chép file MP3 kết quả sang Downloads và xoá thư mục tạm. Model MDX-Net cổ điển vẫn chạy
  trong tiến trình Electron bằng `onnxruntime-node`.
- **AI đồng bộ lời** chạy `faster-whisper-xxl.exe -m <model> --model_dir <…> -l vi -f json -wt True
  --vad_filter False -o <thư mục tạm> -pp <audio>`, đọc tệp JSON (thời gian từng từ) rồi ghép với lời đã dán bằng thuật
  toán căn chuỗi toàn cục (Needleman–Wunsch) trên từ đã chuẩn hoá; phần này nằm trong `src/lib/autoSync.ts` và chỉ dùng
  kiểu dữ liệu nên kiểm tra được riêng. Ý tưởng tham khảo từ các dự án nomadkaraoke/karaoke-gen (MIT),
  theawaken1/airaoke (MIT) và osmanahmadxai/open-karaoke (MIT); hai kho tienqnguyen/Karaoke-Video-Maker-v4 và
  nomadkaraoke/karaoke-generator không có giấy phép nên chỉ tham khảo ý tưởng, không sao chép mã.

### Giấy phép

Dự án phát hành theo **GNU General Public License v3.0 (GPL-3.0)**. Xem file [LICENSE](LICENSE)
để đọc toàn bộ nội dung giấy phép.

---

## English

MuKaraMake — karaoke subtitle maker for PC (Electron + React + Canvas). It follows the Sayatoo SubtitleMaker 2
workflow: load music, load a background image or video, enter the lyrics, time them with tap sync,
preview the word-by-word karaoke effect, then export a video or SRT/LRC/TTML files.

Everything runs locally on your computer — no file is uploaded to any server.

### Features

**Welcome screen & project library**
- The app opens on **Welcome**: the top-left holds quick actions (new project, browse YouTube, import
  audio, video or lyrics, open a project file); on the right sit the **Come back 🐱?** bubble, the
  **Check update** / **Github** buttons and a big clock with the date.
- **Saved projects** sit below as big cover cards, captioned `Title - Artist`. The default cover is the
  app icon (`public/brand/cover-light.png` / `cover-dark.png`); change it with the 🖼 button on a
  card: pick an image file, paste a YouTube link to take the video cover, or go back to the default.
  Projects imported from YouTube take the cover and channel from the video automatically.
- **Saved projects**: `File → Save project` (or `Ctrl+S`) writes to the **on-device library** (IndexedDB)
  together with the music, background and cover, so a project reopens complete without external files.
  Press the cover to open it or **✕** to delete it from the computer.
- **Unsaved work**: the autosaved draft appears as its own card with **Restore** and **Discard**; the
  project open in the window appears as its own card with **Continue editing**.
- `File → Save a copy as .json…` still writes a project file to disk.
- Return to the welcome screen at any time with `File → Welcome / My projects`.

**Download music / video from YouTube**
- `File → Browse YouTube…` (or the **Browse YouTube** card on the welcome screen) opens an in-app
  YouTube browser: type a keyword or paste a video/playlist link, preview inside the window, then
  download.
- Choose **Audio** (MP3/M4A/WAV/OGG/OPUS/FLAC — for the music track) or **Video** (MP4/MKV/WEBM,
  up to 4K — for a moving background). There is a progress bar, a cancel button, and
  **Use as audio** / **Use as background video** buttons to load the downloaded file right away.
- Files are saved in the computer's **Downloads** folder; **Open folder** opens that folder.
- The download link is kept for a short while (newest 40 in `%TEMP%\mukaramake-ytdlp-links.json` and in
  the project). The video thumbnail (`i.ytimg.com/vi/<id>/hq720.jpg…`, taken from yt-dlp's search
  result) is used as the project cover, the art in the music player lyrics view, the backdrop when an
  opened project has no background yet, and the Discord Rich Presence image.
- Downloads use **yt-dlp** installed on the computer (`pip install -U yt-dlp`, or `yt-dlp.exe` on the
  PATH). The app finds it automatically; if it is missing, **Choose yt-dlp.exe…** lets you pick it
  once (the path is remembered). Format conversion uses the ffmpeg bundled with the app (or ffmpeg
  on the PATH).
- Only the desktop build can download; the browser build shows a note and asks you to use
  **Import audio/video**.
- **Community synced lyrics**: inside the YouTube browser, the *Community synced lyrics* box searches
  timed lyrics from **Unison** (Better Lyrics' community database), **Better Lyrics**, **BiniLyrics**
  and **LRCLIB** (toggle each source with its chip; edit the song / artist text before searching).
  Click a result to open the preview. Three playback layouts switch from the top bar: **Video + lyrics**
  (video on the left, lyrics on the right; the background is the playing video frame, blurred), **Subtitles**
  (video fills the window, three lines — previous, current, next — sit at the bottom) and **Music player**
  (blurred cover background, cover art and progress bar on the left, title and lyrics on the right). The
  current line is painted syllable by syllable like karaoke when the source has word timing; line-synced
  sources light the whole line at once. Tracks from
  *… - Topic* channels / art tracks start in the music layout. The two video layouts offer a
  **Resolution** picker (Auto, 1080p, 720p, 480p, 360p). Audio and clock come straight from the mounted
  YouTube player (play / pause, drag the bar, click a lyric line to seek; changing the resolution reloads
  the player and resumes from the same spot). **Use these lyrics** imports the lines (with word timing when the source
  has it) into the project. Unison lyrics show the required *Lyrics from Unison · submitted by …*
  credit.

**Input**
- Audio: MP3, WAV, M4A, OGG, FLAC, AAC (decoded with Web Audio, real waveform shown).
- Background image (JPG/PNG/WebP/GIF) or background video (MP4/WebM/MOV if the codec is supported).
- Lyrics: paste directly, or import **SRT, LRC (including enhanced LRC), KRC, TTML/DFXP/XML, KAS, TXT**.
- Pasted plain lyrics have no time yet: they stay in the lyric table and do not appear on the timeline,
  in the preview or in the video until they are timed (Record, Line tap, Word tap or Auto spread).
- **KAS** files (Sayatoo KaraTitleMaker2 projects, UTF-16LE JSON): read syllable timings, style,
  two-row layout and the five effect modules; export keeps the same GUIDs so Sayatoo can open the file.
- **MIDI / KAR** files (`.mid`, `.midi`, `.kar`): the import dialog lists **channels** with track names
  and note counts — pick the **melody/vocal** channel. Its notes are drawn over the waveform to help
  you time the words, and you can change the channel at any time in the **Melody:** box under the
  timeline.
- **MIDI does not play sound by itself**: `.mid/.kar` files only draw notes and supply lyrics; you still
  need an audio file to listen. In the desktop build the import dialog has a
  **“Render an audio track from the Windows soundfont (gm.dls)”** checkbox: the app reads the General
  MIDI soundfont shipped with Windows (`C:\Windows\System32\drivers\gm.dls`), synthesises every
  channel (using each channel's program, drum kit on channel 10) to a WAV file and loads it as the
  music track — it still plays an audio file, not MIDI. The soundfont is not bundled; it is read from
  the running computer. The browser (dev) build has no such option.
- Lyrics embedded in a KAR file are imported too and **wrap automatically** at word boundaries when a
  line is too long (42-character threshold); each syllable keeps its own time from the file.
- Text in music/lyric files is decoded as BOM → UTF-8 → Windows-1252, with a **mojibake** repair step
  (“Tiáº¿ng Viá»‡t” → “Tiếng Việt”), so Vietnamese lyrics saved in old code pages still read correctly.
- When importing SRT / LRC / TTML / KRC / TXT / MIDI, lines **alternate between row 1 and row 2**
  automatically (line 1 on row 1, line 2 on row 2, line 3 on row 1…), so no manual row switching is
  needed; a line that overlaps the previous one takes the free row. For two singers or two voices
  overlapping, use **Edit → Split overlapping lines into 2 rows** or the Row column button.
- Reopen `.mukara` project files (audio and background are embedded); old `.karaoke.json` files still open.
- **`.mukara` project file**: Notepad shows only gibberish, not the lyrics or JSON inside. This is not
  encryption: the text is only scrambled (XOR with a short key, then a shuffled character table; the
  first line is `KS1`). The app reads and writes it as usual.
- **Autosave**: project, audio and background are written to IndexedDB every 15 seconds and about
  2.5 seconds after editing stops; on the next launch an unfinished draft opens the
  “Recover autosaved draft” dialog with **Restore** and **Discard**.
- **Files on disk**: the desktop build also writes real files — the draft in
  `saves\autosave.mukara` and one `saves\<song name>.mukara` per `Ctrl+S` — inside
  `%APPDATA%\MuKaraMake`, so they survive a restart. Both use the `.mukara` format above.
  `File → Open save folder` opens that folder; `File → Open project file…` reopens a saved file.
- **Interface themes**: `Settings (Ctrl+,) → Theme` changes the colours of the whole app, including
  the timeline and the phone layout. Besides `Dark` and `Light`, there are 5 light themes
  (`Soft glow`, `Cotton pink`, `Mint cream`, `Peach cream`, `Blue sky`) and 3 dark themes
  (`Coral night`, `Slate night`, `Midnight blue`). The choice is remembered on this computer.

**Timing**
- **Record** (the workflow of the Sayatoo / Kara Title Maker 2 guides): click the 🎵 button to pick the
  song, click the first lyric line you want to start from, press **● Record**, then press `Space` as you
  hear each word to release it. At the end of a held line, hold `Space` down and release it when the line
  ends — the line is timed and the next one starts at the next `Space`. Press **■ Stop** (or `Esc`) to
  stop early. To sync one line again, click it and press **● Record** (the song plays from 2.5 s before it).
- **Line tap**: press `Enter` on the beat to mark the start of each line.
- **Word tap**: time each syllable of the selected line.
- **Syllables**: split a line into syllables with their own times.
- **Auto spread**: spread all lyrics evenly across the length of the song.
- Drag a lyric block on the timeline to move it, drag its edges to trim; edit start/end times
  directly in the lyric table.
- **Double-click a syllable cell** on the timeline to change its text; the syllable times inside the
  line are split again for the new text.
- Shift all lines by ±0.1 s, remove syllable timings, delete a line.

**AI auto sync lyrics (PC build only)**
- `Tools → AI auto sync lyrics…` opens the **AI auto sync lyrics** dialog: a speech engine (Whisper through
  faster-whisper) runs on this computer, listens to the loaded track and returns word-level times. No file is
  uploaded.
- Two ways to use it:
  - **Paste lyrics to sync**: paste ready lyrics (or use the lyrics already in the project), one line per row. The
    AI listens to the audio and matches every lyric word to a heard word (punctuation is ignored and tone-mark
    differences such as “ngã/ngả” still match), then times each syllable. Lyric words the engine missed get a time
    spread between the words around them.
  - **Audio → text**: with no lyrics yet, the AI writes the lyrics with word times. Lines break on pauses,
    sentence ends and length (about 42 characters at most).
- The default language is **Vietnamese** (`vi`); English and auto-detect are also offered. Pick a model in the
  dialog: Tiny, Base, Small, Medium, Large v3 — a model already on the computer is marked *installed*, other models
  download on first use. There is a progress bar, a Cancel button, a result preview (times + text, share of matched
  words), then **Apply to project** replaces the current lyrics.
- The app finds the engine by itself: **Subtitle Edit**'s Whisper tool (`faster-whisper-xxl.exe`) in its default
  folder `%APPDATA%\Subtitle Edit\Whisper\Purfview-Whisper-Faster\`, then `faster-whisper-xxl` /
  `whisper-ctranslate2` on the PATH; **Choose engine…** points at it once (remembered in
  `%APPDATA%\MuKaraMake\autosync.json`). Models are read from the engine's `_models` folder or from the Hugging
  Face cache (`~\.cache\huggingface\hub`).
- The web and phone builds have no local speech engine, so this tool works in the desktop app only.

**Song info & Structure**
- `Tools → Song info & structure…` opens the song info card drawn at the start of the video: on/off,
  title, artist, producer, language, cover image, show/hide times, and the **Structure** line in the
  bottom-left corner.
- **Structure** is the ordered list of song parts: Intro, Verse, Pre-Chorus, Chorus, Post-Chorus,
  Hook, Refrain, Bridge, Instrumental, Outro. Each part has a tag image and start/end times. The card
  shows the parts in time order, for example `Structure: Intro – Verse – Chorus`.
- The **Structure track** on the timeline (pink blocks with the tag image and part name, between the
  waveform and the lyric rows) lets you drag a block to move the part and drag its edges to change
  its start/end time. This track is for editing only and is not exported into the video.

**Look (matching Sayatoo parameters)**
- Frame presets: 1920×1080, 1280×720, 4K, square, vertical.
- Font, size, weight, italic, base colour, **karaoke highlight colour**, stroke, shadow, neon
  glow.
- X/Y position, left/center/right alignment, row spacing, next-line preview (smaller + dimmed).
- **Per-singer colours**: each lyric row has a singer name and its own base/highlight/outline/glow
  colours (rows without their own colours use the shared ones). The colours apply to the preview,
  the video and ASS/SRT exports.
- **Quick looks**: two presets taken from reference karaoke videos — *Neon pink + green* (upright,
  green outline, pink glow) and *Pastel blue + pink* (italic, blue row 1, pink row 2, glow in the
  row colour). **Apply** sets colours, outline, glow, font size and both row positions.
- **Japanese karaoke**: two more quick looks — *Japanese · green outline* (white text, green outline
  that sweeps with the song, furigana over kanji, two staggered rows; next line at full colour) and
  *Japanese · romaji* (big romaji karaoke line with the small Japanese line spread above it). Write
  readings right after the kanji: `死(し)にたい` or `{死|し}にたい` (only kana in brackets is a
  reading). Kanji without a typed reading are read automatically by the offline Kuromoji analyzer in
  the desktop app (nothing is sent out), so the romaji line keeps no kanji; typed readings always win.
  Romaji is generated from kana and readings; add spaces to break words. The
  **Text → Japanese karaoke** group turns furigana and romaji on or off, sets their sizes, and picks
  the karaoke effect (text fill or outline colour). Ruby markup is removed from SRT/LRC/ASS/TTML/KAS
  exports.
- **Guide looks**: four looks written from the Vietnamese Kara Title Maker 2 / Sayatoo and Corel
  Video Studio tutorials and checked against the installed KaraTitleMaker2 app and the `.kas` samples
  it wrote — *Kara Title Maker default* (Segoe UI 64, white fill, `#2f7bff` → `#8fd0ff` wipe, black
  3 px outline, 12 px shadow down, row 1 left at 123/780 and row 2 right at 1797/924), *Duet: male ·
  female* (male row blue `#0000ff` wipe, female row red `#ff0000` wipe), *Blue wipe, red outline*
  (from an original sample: Microsoft Sans Serif 64, red 2 px outline, 45° shadow, rows at 128/1792)
  and *Corel safe area* (default colours, lower margin kept free for the title and logo).
  **Sync from sources** reads the four guide pages again (chiaseall.com and
  chiasekinhnghiemdotcom.blogspot.com) and reports which ones still answer and which were rewritten.
  The looks are bundled, so they work offline; a sync only reads the articles and sends no data. In
  the PC build the main Electron process reads the pages, so CORS does not block it.
- Effects: sweep, per word, fade in/out, roll, zoom, background dim.
- **Next line**: the dim preview appears only in gaps between two lines on the same row. At the start
  of the song the row stays completely empty until the line's lead-in starts (default 5 seconds
  before the first word).
- **Piano roll / MIDI**: replaces the old channel card with a falling-notes piano roll for every
  unmuted channel, with on/off, frame position, opacity and colour in the Style / Settings panel; it
  can be included in the exported video.

**Vocal / instrumental separation (PC build only)**
- `Tools → Separate vocals / instrumental…` splits the open song into **Vocals** and
  **Instrumental** (MP3 320 kbps) and lets you load either file as the music track right from the
  dialog.
- **Ultimate Vocal Remover 6**: the app finds `UVR_CLI.exe` from an installed UVR 6
  (`%LOCALAPPDATA%\Programs\Ultimate Vocal Remover 6\`), reads the model list from UVR 6 itself
  (VR Arc, MDX-Net, Demucs…) and asks UVR 6 to separate. **Choose UVR_CLI.exe…** handles a custom
  install location (remembered in `%APPDATA%\MuKaraMake\stems.json`).
- **Built-in MDX-Net**: classic MDX-Net models run inside the app with `onnxruntime-node`; UVR is
  not needed for them.
- Output files are saved in the Downloads folder as `<song name> (Vocals).mp3` and
  `<song name> (Instrumental).mp3`. Progress is shown, with a Cancel button.

**Export**
- **Video**: `File → Render video…` opens the **Export video** window where you choose:
  - Resolution: 480p, 720p (HD), 1080p (Full HD), 1440p (2K), 2160p (4K).
  - Frame rate: 24, 25, 30, 50, 60 fps.
  - File type: MP4, MOV, MKV (H.264 + AAC) or WebM (VP9 + Opus).
  
  Press **Export** and pick the save location; the same window becomes the waiting window with the
  **exported percentage**, a **progress bar**, the **estimated time left** and a Cancel button. In the
  desktop build every frame is drawn at the chosen resolution and piped straight into **ffmpeg** — no
  screen recording, no dropped frames, and it keeps working while the window is in the background.
  During export the app sends up to 4 frames at once to ffmpeg, seeks the background video ahead for
  the next frame and pauses the preview to save work — faster, with the same resolution, fps, codec
  and quality. The web (dev) build still records in real time with MediaRecorder and saves WebM/MP4
  depending on the available codec.
- **SRT**, **SRT (styled)** (`<font color face>` + `<b>`), **LRC**, **KRC** (Kugou karaoke,
  syllable-level), **ASS** (Aegisub, with `\k` per syllable, `\pos`/`\an` for two rows and per-singer
  styles), **TTML** (with `<span>` per syllable once words are timed).
- **KAS** (Sayatoo KaraTitleMaker2 project, UTF-16LE): writes the correct `rows`/`element` in
  milliseconds and keeps the five module GUIDs (Fill, Signals, Mask, Zoom, CrossFade), so Sayatoo can
  open the file again.
- **PNG** of the current frame.
- **Project .mukara** (the app's own file; Notepad shows only gibberish).

### Run the web build (dev)

```bash
npm install
npm run web          # http://127.0.0.1:3000
npm run build        # static build into dist/
```

### Run as a desktop app (PC)

```bash
npm install
npm run build
npm run electron                    # open the app window
```

Dev mode with hot reload (serves the source directly, no build needed):

```bash
npm run electron:dev
```

**Shortcut that runs straight from the source:** double-click `MuKaraMake Dev.lnk` in the project
folder. The shortcut starts `MuKaraMake Dev.vbs` → `scripts/dev.mjs`: Vite serves `src/` on 127.0.0.1 and
Electron opens a window with the full desktop bridge (Rich Presence, yt-dlp, ffmpeg) — no
`npm run build` for each test. Run `npm install` once first. Close the window and both stop; the log is
`%TEMP%\mukaramake-dev.log`. Recreate the shortcut with `powershell -File scripts/make-shortcut.ps1`.

```bash
npm run dist:win
```

### Karaoke Player (the app opens in the player; PC only)

The app starts on the **Connect to your device** screen with a 5-character code. Press **Continue to songs →**
(or Enter) for the song library; **Editor** goes back to the project editor (`File → Karaoke player` reopens it).

- **Song library**: the `Documents\MuKaraMake Player` folder (one folder per song with `Infosong.txt`, audio,
lyrics `.lrc/.srt/.krc/.ttml`, cover, background image/video). The app gives every new song a 6-digit **ID**
(000001, 000002…) and stores it in `Infosong.txt` and `index.json`. Add songs with **+ Add song** (a folder
or song files) or the **Search on YouTube** tab (needs yt-dlp; downloads audio + cover and tries to fetch
synced lyrics). The card grid follows the Karaoke Platinum look: cover art, ID badge, audio/MIDI icons, 18+
badge, title, artist. Hover a cover for **+ Queue**, **Edit** (title/artist) and **Remove** (Recycle Bin).
- **Song ID input**: type 6 digits then Enter to play; Esc goes back.
- **Karaoke view**: two lyric rows (current line sweeps green, next line dimmed), background image/video,
`NEXT SONG: 000005 | 000004` at the top-left and a control bar at the bottom (play/pause, seek, volume,
Full/Instrumental/Vocals track, microphone, queue, full screen). A finished song plays the next one in the
queue. Keys: `Space` play/pause, `Esc` back to the library, `Shift` + `←/→` seek 5 s.
- **Phone remote**: the PC runs a small HTTPS server on the local network (port 8443, next free port if busy).
On the phone (same Wi-Fi) open the address shown on the Connect screen (e.g. `https://192.168.1.20:8443`)
and enter the 5-character code. The first visit shows a self-signed certificate warning — choose
**Advanced → Proceed**. The phone becomes a remote: now playing, play/pause, seek, volume, track, pick a
song and play, add to the Up next queue, and **Use this phone as microphone** (streams the phone mic over
the LAN to the PC; on the PC pick `Mic: off / PC / phone` and set the mic volume on the control bar — use
headphones on the PC to avoid feedback). If the phone cannot open the address, allow the app in Windows
Firewall (private network) and check that both devices share the Wi-Fi.
- **MuKaraMake Remote phone app (`phone/`)**: a separate Android app (appId `com.karaokestudio.remote`);
the studio Android project (`android/` and the root `capacitor.config.json`) is not changed. The PC Connect
screen shows its own name `PC-XXXXXX` (saved in the app data folder) and a 5-**digit** code; the phone has
its own name `MOBILE-XXXXXX`. Both devices show each other's name after pairing. Two connection types:
  - **Wi-Fi**: both devices use the same Wi-Fi network. The app finds the PC on the network (UDP port
  47832) and lists it under **Existing equipment** (a typed PC address also works; default port 8080). The
  PC adds a plain HTTP + WebSocket server on port 8080 (next free port if busy) for the app, with no
  certificate warning.
  - **Bluetooth**: the PC compiles a small helper (C# on the built-in .NET Framework) that opens an RFCOMM
  service with an SDP record; nothing extra to install. On the phone open the **Bluetooth** tab, press
  **Find Bluetooth devices** and pick the PC (its Windows name). The first connection asks to pair both
devices; after pairing, Bluetooth carries control, song picking and the microphone like Wi-Fi (the PC needs
a working Bluetooth radio that is on).
  - Screens follow the phone layout: **Existing equipment** (Wi-Fi/Bluetooth) → **Enter connection code**
  (number pad) → **Search on YouTube** (searches with yt-dlp on the PC; tap a result to download it into the
  PC library and play it) / **device directory** (enter a 6-digit song ID) → **Playlist** (now playing, up
  next, play/pause, restart, volume) → **connect microphone** (phone mic; it keeps running when you go back
  to the song ID pad).
  Build the APK: `cd phone && npm install && npm run apk` (or `npm run phone:apk` from the repo root); it
  needs JDK 21 and the Android SDK. The APK is at `phone/android/app/build/outputs/apk/debug/app-debug.apk`.
- **Scoring & MIDI**: press **MIDI & score** on the control bar while a song plays. The app reads the song's
MIDI file (`.mid`/`.kar`; add one with **Add MIDI file…** or put a MIDI file in the song folder), lists the
MIDI channels so you can pick the guide melody, and lets you choose the lyrics from the MIDI file (when it
has karaoke lyrics) or from the song's lyric file.
  - **Make MIDI from the vocals with GAME**: in that panel install a GAME model — **Small** (46 MB),
  **Medium** (180 MB) or **Large** (362 MB) — from the `openvpi/GAME` release page; models are saved in the
  app data folder, and you can switch or remove them. Press **Create MIDI from vocals**: the app turns the
  song's **Vocals** file into `Midi.mid` (stored as `Midi:` in `Infosong.txt`). Downloading a model needs the
  internet once; transcription then runs on this computer.
  - **How scoring works**: the app compares the singer's pitch (PC or phone microphone) with the guide note
  pitch on the chosen MIDI channel, with automatic octave matching for any voice. A note that is accurate
  (within 0.85 semitone) scores full credit; a close note (within 1.75 semitones) scores half. The score is
  duration-weighted from 0 to 100. While singing you see a rolling pitch lane, live score and combo; at the
  end a result card shows the grade (S/A/B/C/D/E), stars and good/close/missed notes, and saves the best
  score per song (the queue plays next after 10 seconds). Turn on a microphone (`Mic: PC` or `Mic: phone`)
  to score. Songs without a MIDI guide do not score yet.
  - **Microphone delay test**: with a microphone on, press `Delay` on the player bar and then **Start test**. Sing
  the notes **Do Re Mi Fa Sol La Si Do** as each tile lights up. The app compares when the note shows with when
  the matching pitch arrives from the mic, and shows the average delay (for example `0.50 s`). Scoring subtracts
  this delay from the song time, so late voice data from a phone microphone still lines up with the right note.
  The delay is saved on this computer; press **Reset to 0** to clear it.

### Discord Rich Presence (PC build and web build)

- With Discord open, your Discord profile shows **MuKaraMake** and the song you are working on: title,
  artist and playback time. The welcome screen shows *At the welcome screen*. The app only talks to the
  Discord client on this computer; nothing is sent to the internet.
- Title and artist come from the **Song info & structure** card (`Tools → Song info & structure…`). With
  no title, the profile shows the project name; with no artist, it shows *Making karaoke lyrics*.
- Image: the profile uses the YouTube thumbnail of the downloaded song
  (`i.ytimg.com/vi/<id>/hq720.jpg…`), or the project cover when the cover is a public https link.
  Turn it off in `Settings → General → Discord`. When off, or when the cover is a picture from this
  computer, the profile shows the note icon of the app theme (`nenden` for dark, `nentrang` for light).
- When the project has a YouTube link, the profile also has a **Watch on YouTube** button (the same way
  PreMiD shows YouTube activity).
- Web build: run `npm run web` and open http://127.0.0.1:3000 — the dev server relays the activity to
  Discord. The static build has no Rich Presence.
- The note icons live in **Rich Presence → Art Assets** of the app in the Discord Developer Portal.

### Making one song (5 steps)

1. **File → Import audio** to pick the music file, or **Browse YouTube** to download the song and
   press **Use as audio**.
2. **File → Import lyrics** (SRT/LRC/KRC/TTML/KAS/**MID|KAR**) or **Paste** plain lyrics; for plain
   text turn on “Spread across the audio” to spread the times, or leave it off and time them in step 3.
   For `.mid/.kar`, pick the melody channel in the dialog, then time the lyrics against the notes drawn
   over the waveform.
3. Click the first lyric line, then press **● Record** (Timeline toolbar, Sync group): the song plays from
   the playhead. Press `Space` as you hear each word to release it; on the last word of a line, hold
   `Space` and release it when the line ends. The line is timed and the next one follows automatically;
   Record stops after the last line. To time one line again, click it and press **● Record**. For two
   singers or two overlapping voices, use **Edit → Split overlapping lines into 2 rows** after timing.
4. For line-only or word-only timing: turn on **Line tap** / **Word tap** and press `Enter` (press
   **Syllables** first to split the line into words). Double-click a syllable cell to fix its text;
   adjust colour/stroke/shadow in the right panel.
5. **File → Render video** → choose resolution, fps and file type → **Export**. You can add the song
   info card and Structure parts before exporting.

No manual saving is needed: the draft is autosaved continuously. If the app crashes or is closed by
mistake, the recovery dialog appears on the next launch; **Discard draft** deletes the draft for good.

### Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / pause; while **Record** is on: release the next word, hold at the end of a line |
| `Esc` | Stop **Record** early |
| `Enter` | Place a tap (Line tap / Word tap) |
| `←` / `→` | Seek 1 second (`Shift` = 5 seconds) |
| `Del` | Delete the selected line |
| `Ctrl` + `S` | Save project |
| `Ctrl` + `N` | New project |
| `Ctrl` + `,` | Open Settings |
| Mouse wheel on the timeline | Zoom (hold `Shift` to zoom around the pointer) |

### Source layout

```
src/
  App.tsx                 main application logic
  types.ts                data types + default style
  components/Welcome.tsx  welcome screen: quick actions + saved/unsaved projects
  components/YouTubeDialog.tsx  browse YouTube, preview, download audio/video, community lyrics
  components/LyricsPreview.tsx   synced-lyrics preview over the YouTube player
  lib/lyricsSources.ts          lyrics sources: Unison, Better Lyrics, BiniLyrics, LRCLIB
  lib/styleSources.ts           guide looks + sync (read-only check) of the four source articles
  lib/projectFile.ts            read/write the .mukara project file: simple text scrambling (not encryption), old .karaoke.json still opens
  components/AutoSyncDialog.tsx AI auto sync lyrics: paste lyrics to sync or turn audio into text
  components/StemDialog.tsx     vocal/instrumental separation: UVR 6 + MDX-Net models
  components/SongInfoDialog.tsx song info card + Structure parts
  components/WordEditDialog.tsx edit the text of one syllable
  components/ExportVideoDialog.tsx resolution/fps/file type picker and export progress window
  lib/audioEngine.ts      playback, waveform, audio track capture for the recorder
  lib/library.ts          on-device project library (IndexedDB: saved projects + embedded media)
  lib/ytdlp.ts            data types + bridge to yt-dlp in Electron
  lib/stems.ts            data types + bridge to vocal separation in Electron
  lib/autoSync.ts         AI lyric sync: engine types and bridge, heard-word matching, line building
  lib/renderer.ts         draw a karaoke frame on the canvas
  lib/songInfo.ts         draw the song info card and Structure tag images
  lib/midiOverlays.ts     falling-notes piano roll + pitch guide
  lib/parsers.ts          read SRT / LRC / KRC / TTML / TXT
  lib/midi.ts             read .mid/.kar: channels + melody notes, KAR lyric wrapping, encoding repair
  lib/dls.ts              read the Windows gm.dls soundfont (instruments, samples, loops)
  lib/midiAudio.ts        render MIDI to WAV with the Windows soundfont (offline synth + WAV writer)
  lib/exporters.ts        write SRT / LRC / KRC / TTML / ASS
  lib/kas.ts              read / write .kas (Sayatoo): UTF-16LE, style, 5 module GUIDs
  lib/autosave.ts         autosave + recovery (IndexedDB, localStorage fallback)
  lib/videoExport.ts      real-time video recording (MediaRecorder) + PNG export
  lib/ffmpegExport.ts     offline render: draw each frame, pipe raw RGBA to ffmpeg (desktop)
  components/             MenuBar, Preview, LyricList, Inspector, Timeline, Transport
public/tags/              tag images for the Structure parts (intro, verse, chorus…)
electron/main.cjs         Electron shell, render/stems IPC, ffmpeg, gm.dls, UVR 6, YouTube via yt-dlp
electron/preload.cjs      contextBridge for render, stems, soundfont and yt-dlp
```

### Android build (phone)

The app is packaged with **Capacitor** (`android/`) and shares the UI code with the PC build.

```bash
npm install
npm run android:apk     # web build + sync + gradlew assembleDebug
```

The APK is at `android/app/build/outputs/apk/debug/app-debug.apk`. It needs JDK 21 and the Android
SDK (`ANDROID_HOME` pointing to the SDK folder, `compileSdk 37`, `build-tools 37.0.0`).

**Phone layout**: below 860px the app switches to one column with a bottom tab bar —
**Lyrics / Preview / Style / Timeline**; buttons and inputs are larger for fingers, menus span the
full width, dialogs slide up from the bottom, and safe areas are kept for the notch and the
navigation bar.

**Differences from the PC build**: the phone build has no yt-dlp, ffmpeg, vocal separation (UVR) or
Windows soundfont. Video is recorded in real time (MediaRecorder), and exported files
(SRT/LRC/KRC/KAS/ASS/TTML/PNG/MP4) are written to temporary storage and then handed to the Android
share sheet to save into Downloads.

### Build a Windows .exe

```bash
npm install
npm run dist:win
```

Result: `release/MuKaraMake-<version>.exe` — a single portable executable (no install needed).
It is not code-signed, so the first launch may show Windows SmartScreen: “More info → Run anyway”.
The `release/win-unpacked/` folder holds the unpacked build if you want a faster start or to copy it
elsewhere.

### Technical notes

- The desktop build renders with **ffmpeg** (`ffmpeg-static`, an ~80 MB binary extracted to
  `app.asar.unpacked`): each frame is drawn at the exact time and sent as raw RGBA; ffmpeg encodes
  H.264 `-preset veryfast -crf 18` + AAC (MP4/MOV/MKV) or VP9 + Opus (WebM). It does not depend on
  the screen recording speed; 1080p30 measured ~9 ms/frame on the renderer side. The browser build
  (no Electron) still uses real-time MediaRecorder.
- During video export the renderer sends up to 4 frames at once to ffmpeg (4 at 1080p, 3 at 4K), seeks
  the background video for the next frame while the current one is drawn, reports progress at most 20
  times per second and pauses the preview. The ffmpeg settings (codec, CRF, preset, fps) are unchanged,
  so the video quality stays the same.
- Export resolutions are drawn by scaling the original frame (480p → 3840×2160), so the layout, text
  sizes and positions stay the same as in the preview.
- A background video is seeked to the exact frame during offline rendering; if the file cannot seek,
  that frame uses the current picture (up to 0.5 s wait per seek).
- MP4 is only available when the codec is supported (recent Chromium supports H.264/MP4 in
  MediaRecorder); otherwise the app falls back to WebM.
- Background images/videos are embedded into the project so it reopens complete; very large videos
  (>60 MB) only keep a temporary path for the session and are not embedded in the project file.
- Autosave uses IndexedDB (audio/background data can be tens of MB, beyond localStorage limits); if
  IndexedDB is not available, only the lyrics and style are kept in localStorage. There is only one
  draft (the latest); it is deleted on Discard or when a new project is created.
- Per-row singer colours live in `style.rows`, so they are saved in the project and used by the
  preview, ASS and styled SRT. A `.kas` file has no per-singer concept, so KAS export keeps only the
  position/alignment of the two rows.
- `.kas` is Sayatoo's UTF-16LE JSON (BOM `FF FE`) with times in milliseconds and 32-bit ARGB colours.
  Imported files keep `modules`, `project_setting` and any unknown style keys; export overwrites only
  the keys the app can edit. Sayatoo has no GUID for the Roll effect, so Roll is written as a
  cross-fade, and the second colour stops of the stroke are kept as they are.
- The project library and the draft use two separate IndexedDB databases; there is only one draft (the
  latest), deleted when a project is saved, on Discard, or when a new project is created. The chosen
  yt-dlp path is stored in `%APPDATA%/MuKaraMake/ytdlp.json`; the `UVR_CLI.exe` path is stored in
  `stems.json` in the same folder.
- YouTube search uses `yt-dlp "ytsearch…" --dump-json`; downloads use `-x --audio-format …` for audio
  and `bv*+ba --merge-output-format` for video, with uniquely named temporary files so the result can
  be found again after yt-dlp merges or converts it.
- **UVR 6** separation: the app runs `UVR_CLI.exe list-models` to read the models, then
  `UVR_CLI.exe separate --method <method> --model <name> --defaults --format MP3 --set mp3_bit_set=320k --output <temp folder> <file>`,
  copies the resulting MP3 files to Downloads and removes the temp folder. Classic MDX-Net models
  still run inside the Electron process with `onnxruntime-node`.
- **AI lyric sync** runs `faster-whisper-xxl.exe -m <model> --model_dir <…> -l vi -f json -wt True
  --vad_filter False -o <temp folder> -pp <audio>`, reads the JSON (word times) and aligns it with the pasted lyrics by
  a global sequence alignment (Needleman–Wunsch) over normalised words; the logic lives in `src/lib/autoSync.ts` and
  only uses types, so it can be checked on its own. Ideas were taken from nomadkaraoke/karaoke-gen (MIT),
  theawaken1/airaoke (MIT) and osmanahmadxai/open-karaoke (MIT); the two repositories
  tienqnguyen/Karaoke-Video-Maker-v4 and nomadkaraoke/karaoke-generator have no licence, so only ideas were
  consulted and no code was copied.

### License

This project is released under the **GNU General Public License v3.0 (GPL-3.0)**. See the
[LICENSE](LICENSE) file for the full license text.
