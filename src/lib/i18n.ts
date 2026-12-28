import { useSyncExternalStore } from 'react';

/**
 * Interface language. English is the source language of the code: the app is
 * written in English and a Vietnamese dictionary maps each visible phrase.
 * `applyLanguage` rewrites the rendered page (text nodes plus title, placeholder
 * and aria-label attributes), so every screen follows the switch without a
 * second copy of the JSX.
 */
export type Lang = 'en' | 'vi';

const STORAGE_KEY = 'karaoke-studio.lang';

function readStoredLang(): Lang {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (value === 'vi' || value === 'en') return value;
  } catch {
    // Storage can be blocked; English stays the default.
  }
  return 'en';
}

let lang: Lang = typeof window === 'undefined' ? 'en' : readStoredLang();
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return lang;
}

export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // The switch still works for this session.
  }
  listeners.forEach((cb) => cb());
  applyLanguage();
}

export function subscribeLang(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, getLang);
}

/* ------------------------------------------------------------ dictionary */

/** Visible English phrase → Vietnamese. */
const VI: Record<string, string> = {
  // Soundfont and fonts
  Soundfont: 'Bộ âm thanh',
  'Choose .sf2 / .dls…': 'Chọn tệp .sf2 / .dls…',
  'Use Windows gm.dls': 'Dùng gm.dls của Windows',
  'Render an audio track from the soundfont and load it as the audio file':
    'Kết xuất âm thanh từ bộ âm thanh và nạp làm tệp âm thanh',
  'Soundfont render is only available in the desktop app':
    'Chỉ bản máy tính mới kết xuất được bằng bộ âm thanh',

  // Phone panel tabs
  'Tap to the beat': 'BẤM THEO NHỊP',
  'turn on': 'bật',
  Lyrics: 'Lời',
  Preview: 'Xem trước',
  Style: 'Kiểu',
  'Editor panels': 'Các bảng biên tập',

  // Settings dialog
  Settings: 'Cài đặt',
  'Settings…': 'Cài đặt…',
  General: 'Chung',
  Look: 'Hiển thị',
  MIDI: 'MIDI',
  'Show before the line': 'Hiện trước dòng',
  'Keep after the line': 'Giữ sau dòng',
  'Default font': 'Phông mặc định',
  'Background colour': 'Màu nền',
  'show the project cover': 'hiện ảnh bìa dự án',
  'The cover appears on your Discord profile. When it is off, or the cover is an image from this computer, Discord shows the note icon of the app theme.':
    'Ảnh bìa hiện trên hồ sơ Discord. Khi tắt, hoặc khi ảnh bìa là ảnh lấy từ máy này, Discord hiện ảnh nốt nhạc theo nền app.',
  'show the channel card': 'hiện bảng kênh',
  'show the pitch guide of the vocal channel': 'hiện dải cao độ của kênh hát',
  'Both overlays are drawn into the video when you render, and can be switched off at any time.':

    'Cả hai lớp này được vẽ vào video khi kết xuất, và có thể tắt bất cứ lúc nào.',
  'A line appears this many seconds early so the singer can read it. After the last word it stays for the hold time, or shorter when the next line on that row starts sooner.':

    'Dòng lời hiện sớm bấy nhiêu giây để người hát đọc trước. Sau từ cuối, dòng giữ thêm thời gian này, hoặc ngắn hơn nếu dòng kế tiếp trên hàng đó tới sớm.',
  'Used when the project has no background picture or video.':

    'Dùng khi dự án không có ảnh hoặc video nền.',
  'In the preview, click a channel row on the card to mute or unmute that channel.':

    'Trong khung xem trước, nhấn vào một hàng kênh để tắt hoặc bật tiếng kênh đó.',
  'Lyric timing': 'Thời gian lời',
  'Show before': 'Hiện trước',
  'Keep after': 'Giữ sau',
  'MIDI overlays': 'Lớp phủ MIDI',
  'Channel card': 'Bảng kênh',
  'Pitch guide': 'Dải cao độ',
  'note highway': 'dải nốt hướng dẫn',
  'A line appears this many seconds early. After its last word it stays for the hold time, or less when the next line on that row comes sooner.':

    'Dòng lời hiện sớm bấy nhiêu giây. Sau từ cuối, dòng giữ thêm thời gian này, hoặc ngắn hơn nếu dòng kế tiếp trên hàng đó tới sớm.',
  'Both are drawn in the preview and in the rendered video. Click a channel row in the preview to mute it.':

    'Cả hai được vẽ trong khung xem trước và trong video kết xuất. Nhấn một hàng kênh ở khung xem trước để tắt tiếng kênh đó.',
  'A chosen soundfont is kept for this computer and used for every MIDI render.':

    'Bộ âm thanh đã chọn được giữ trên máy này và dùng cho mọi lần kết xuất MIDI.',

  // Menu titles
  File: 'Tệp',
  Edit: 'Sửa',
  View: 'Xem',
  Tools: 'Công cụ',
  Help: 'Trợ giúp',
  Language: 'Ngôn ngữ',
  Theme: 'Giao diện',
  Dark: 'Tối',
  Light: 'Sáng',
  'Soft glow': 'Sáng mờ',
  'Cotton pink': 'Hồng pastel',
  'Mint cream': 'Bạc hà',
  'Peach cream': 'Đào kem',
  'Blue sky': 'Trời xanh',
  'Coral night': 'Đêm san hô',
  'Slate night': 'Đêm xám',
  'Midnight blue': 'Xanh đêm',

  // File menu
  'Welcome / My projects': 'Trang chủ / Dự án của tôi',
  'New project': 'Dự án mới',
  'Open project file…': 'Mở tệp dự án…',
  'Save project': 'Lưu dự án',
  'Save a copy as .json…': 'Lưu bản sao .json…',
  'Open save folder': 'Mở thư mục lưu',
  'The save folder could not be opened.': 'Không mở được thư mục lưu.',
  'Could not save the file on this phone.': 'Không lưu được tệp trên điện thoại này.',
  'Browse YouTube…': 'Duyệt YouTube…',
  'Import audio…': 'Nhập âm thanh…',
  'Import background image…': 'Nhập ảnh nền…',
  'Import background video…': 'Nhập video nền…',
  'Import lyrics / MIDI (SRT / LRC / KRC / TTML / KAS / MID / KAR / TXT)…':
    'Nhập lời / MIDI (SRT / LRC / KRC / TTML / KAS / MID / KAR / TXT)…',
  'Export SRT': 'Xuất SRT',
  'Export SRT (styled)': 'Xuất SRT (có định dạng)',
  'Export LRC': 'Xuất LRC',
  'Export KRC (karaoke)': 'Xuất KRC (karaoke)',
  'Export KAS (Sayatoo)': 'Xuất KAS (Sayatoo)',
  'Export ASS (Aegisub)': 'Xuất ASS (Aegisub)',
  'Export TTML': 'Xuất TTML',
  'Render video…': 'Kết xuất video…',
  'Export current frame (PNG)': 'Xuất khung hình hiện tại (PNG)',

  // Edit menu
  'Add line at playhead': 'Thêm dòng tại vị trí phát',
  'Delete selected line': 'Xoá dòng đã chọn',
  'Move selected line to the other row': 'Chuyển dòng đã chọn sang hàng kia',
  'Generate syllables': 'Tạo âm tiết',
  'Remove syllable timings': 'Xoá thời gian âm tiết',
  'Spread lines evenly': 'Dàn đều các dòng',
  'Split overlapping lines into 2 rows': 'Tách dòng chồng lên 2 hàng',
  'Shift all lines +0.10s': 'Dời tất cả +0,10 giây',
  'Shift all lines −0.10s': 'Dời tất cả −0,10 giây',
  'Clear all lyrics': 'Xoá toàn bộ lời',

  // View menu
  'Show next line': 'Hiện dòng kế tiếp',
  'Center text horizontally': 'Căn giữa chữ theo chiều ngang',
  'Reset style': 'Đặt lại kiểu',
  'Background dim +10%': 'Tối nền +10%',
  'Background dim −10%': 'Tối nền −10%',

  // Tools menu
  'Line tap sync': 'Bắt nhịp theo dòng',
  'Word tap sync': 'Bắt nhịp theo âm tiết',
  'AI auto sync lyrics…': 'AI đồng bộ lời tự động…',
  'Separate vocals / instrumental…': 'Tách giọng / nhạc nền…',
  'Paste lyrics…': 'Dán lời…',
  'Generate syllables for selection': 'Tạo âm tiết cho phần chọn',

  // Help menu
  'Keyboard shortcuts': 'Phím tắt',
  'About MuKaraMake': 'Giới thiệu MuKaraMake',

  // Transport
  Stop: 'Dừng',
  'Play / Pause (Space)': 'Phát / Tạm dừng (Space)',
  'no audio': 'chưa có âm thanh',
  Back: 'Quay lại',

  // Lyric list
  Row: 'Hàng',
  Start: 'Bắt đầu',
  End: 'Kết thúc',
  Paste: 'Dán',
  'lyric text': 'nội dung lời',
  'Paste lyrics from text': 'Dán lời từ văn bản',
  'Double-click to move the playhead here': 'Nhấp đúp để đưa vị trí phát tới đây',
  'No lyrics yet.': 'Chưa có lời.',
  'Lyrics (': 'Lời bài hát (',
  'a lyric sheet, or use': 'bản lời, hoặc dùng',
  'File → Import Lyrics': 'Tệp → Nhập lời',
  'for SRT / LRC / TTML.': 'cho SRT / LRC / TTML.',
  'Add a line with': 'Thêm dòng bằng',
  '• Add a line with': '• Thêm dòng bằng',
  '• Use': '• Dùng',
  ', then place the playhead and press': ', đặt vị trí phát rồi nhấn',
  'in Tap Sync mode to time each line.': 'ở chế độ Bắt nhịp để đặt thời gian cho từng dòng.',
  'to give every word its own karaoke time.': 'để mỗi từ có thời gian karaoke riêng.',

  // Inspector tabs and labels
  Basic: 'Cơ bản',
  Text: 'Chữ',
  Effects: 'Hiệu ứng',
  Screen: 'Màn hình',
  Preset: 'Mẫu',
  Width: 'Rộng',
  Height: 'Cao',
  'Background dim': 'Độ tối nền',
  Layout: 'Bố cục',
  Align: 'Căn lề',
  Left: 'Trái',
  Center: 'Giữa',
  Right: 'Phải',
  'Position X': 'Vị trí X',
  'Position Y': 'Vị trí Y',
  'Row gap': 'Khoảng cách hàng',
  'Next line': 'Dòng kế tiếp',
  'show preview': 'hiện xem trước',
  'Row layout (two rows)': 'Bố cục hàng (hai hàng)',
  Singer: 'Ca sĩ',
  'Text color': 'Màu chữ',
  'Karaoke color': 'Màu karaoke',
  Colours: 'Màu',
  'Use shared colours': 'Dùng màu chung',
  'Row 1 left · Row 2 right': 'Hàng 1 trái · Hàng 2 phải',
  Shared: 'Chung',
  'Back to one shared position': 'Về một vị trí chung',
  shared: 'chung',
  'Quick looks': 'Kiểu nhanh',
  Apply: 'Áp dụng',
  'Neon pink + green': 'Neon hồng + xanh lá',
  'Bold upright, green outline, pink glow. Row 1 left, row 2 indented.':
    'Đứng, đậm, viền xanh lá, quầng hồng tím. Hàng 1 bên trái, hàng 2 thụt vào.',
  'Pastel blue + pink': 'Pastel xanh + hồng',
  'Bold italic, blue row and pink row, soft glow in the row colour.':
    'Nghiêng, đậm, hàng xanh và hàng hồng, quầng sáng cùng màu hàng.',
  'Japanese · green outline': 'Tiếng Nhật · viền xanh lá',
  'White text, green outline that sweeps with the song, furigana above kanji. Type 死(し) or {死|し} for readings.':
    'Chữ trắng, viền xanh lá chạy theo lời, furigana trên chữ Hán. Gõ 死(し) hoặc {死|し} để nhập cách đọc.',
  'Japanese · romaji': 'Tiếng Nhật · kèm romaji',
  'Big romaji karaoke line with the small Japanese line above it, furigana and green outline sweep.':
    'Dòng romaji lớn chạy karaoke, dòng tiếng Nhật nhỏ ở trên, có furigana và viền xanh lá chạy theo lời.',
  'Japanese karaoke': 'Karaoke tiếng Nhật',
  'furigana above kanji': 'furigana trên chữ Hán',
  'Ruby size': 'Cỡ furigana',
  Romaji: 'Romaji',
  'romaji karaoke line': 'dòng romaji chạy karaoke',
  'Small text': 'Chữ nhỏ',
  'Karaoke effect': 'Hiệu ứng chạy chữ',
  'Fill colour': 'Tô màu chữ',
  'Outline colour': 'Đổi màu viền',
  'Write readings right after the kanji: 死(し)にたい or {死|し}にたい. Only kana inside brackets counts as a reading. Romaji is made from kana and readings; put spaces where words should break.':
    'Gõ cách đọc ngay sau chữ Hán: 死(し)にたい hoặc {死|し}にたい. Chỉ phần trong ngoặc toàn kana mới được tính là cách đọc. Romaji được tạo từ kana và cách đọc; thêm dấu cách ở chỗ muốn ngắt từ.',
  'Guide looks': 'Kiểu từ bài hướng dẫn',
  'Open article': 'Mở bài viết',
  'Sync from sources': 'Đồng bộ từ nguồn',
  Sync: 'Đồng bộ',
  'not reachable': 'không đọc được',
  'Reading the source articles…': 'Đang đọc các bài viết nguồn…',
  'Bundled guide looks. Sync to check the source articles.':
    'Kiểu mẫu có sẵn trong app. Đồng bộ để kiểm tra các bài viết nguồn.',
  'Sources reachable': 'Số nguồn đọc được',
  'article(s) changed': 'bài viết đã thay đổi',
  'last sync': 'đồng bộ lúc',
  'the article changed since the last sync': 'bài viết đã thay đổi kể từ lần đồng bộ trước',
  'Kara Title Maker default': 'Mặc định Kara Title Maker',
  'Segoe UI 64, white fill, blue wipe #2f7bff → #8fd0ff, black 3 px outline, shadow 12 px down, row 1 left and row 2 right.':
    'Segoe UI 64, chữ trắng, chữ chạy xanh #2f7bff → #8fd0ff, viền đen 3 px, bóng đổ xuống 12 px, hàng 1 trái và hàng 2 phải.',
  'Duet: male · female': 'Song ca: nam · nữ',
  'Row 1 blue wipe, row 2 red wipe (running colours of the app), white fill, black outline. Row 1 left, row 2 right.':
    'Hàng 1 chữ chạy xanh, hàng 2 chữ chạy đỏ (màu chạy của app gốc), chữ trắng, viền đen. Hàng 1 trái, hàng 2 phải.',
  'Blue wipe, red outline (sample)': 'Chữ chạy xanh, viền đỏ (mẫu gốc)',
  'From the original app sample: Microsoft Sans Serif 64, blue wipe, red 2 px outline, 45° shadow, rows at 128 / 1792.':
    'Theo mẫu từ app gốc: Microsoft Sans Serif 64, chữ chạy xanh, viền đỏ 2 px, bóng 45°, hai hàng lệch 128 / 1792.',
  'Corel safe area': 'Vùng an toàn Corel',
  'Original colours, rows lifted above the lower fifth to leave room for the Corel title and logo.':
    'Màu mặc định của app gốc, hai hàng nâng lên trên phần năm dưới để chừa chỗ cho tiêu đề và logo trong Corel.',
  Italic: 'Nghiêng',
  'italic text': 'chữ nghiêng',
  'Outline color': 'Màu viền',
  'Glow color': 'Màu quầng sáng',
  'Glow (neon outline)': 'Quầng sáng (viền neon)',
  '× font': '× cỡ chữ',
  Font: 'Phông chữ',
  Family: 'Tên phông',
  Size: 'Cỡ',
  Weight: 'Độ đậm',
  Regular: 'Thường',
  'Semi bold': 'Đậm vừa',
  Bold: 'Đậm',
  'Extra bold': 'Rất đậm',
  Black: 'Đậm nhất',
  Tracking: 'Giãn chữ',
  'Fill (Solid / Gradient)': 'Tô (đơn sắc / chuyển sắc)',
  'Fill mode': 'Kiểu tô',
  Solid: 'Đơn sắc',
  'Linear gradient': 'Chuyển sắc thẳng',
  'Radial gradient': 'Chuyển sắc tròn',
  'Second color': 'Màu thứ hai',
  'Karaoke fill': 'Tô karaoke',
  Angle: 'Góc',
  Stroke: 'Viền',
  Enabled: 'Bật',
  Color: 'Màu',
  Shadow: 'Bóng',
  Blur: 'Mờ',
  'Offset X': 'Lệch X',
  'Offset Y': 'Lệch Y',
  Karaoke: 'Karaoke',
  Mode: 'Chế độ',
  Sweep: 'Quét',
  'Per word': 'Theo từ',
  None: 'Không',
  'Fade in': 'Hiện dần',
  'Fade out': 'Mờ dần',
  'Delay time': 'Độ trễ',
  'Line transition': 'Chuyển dòng',
  Type: 'Kiểu',
  Fade: 'Mờ dần',
  Roll: 'Cuộn',
  Zoom: 'Phóng',
  Scale: 'Tỉ lệ',
  Opacity: 'Độ đục',
  'Fade in / Fade out set how long the transition takes.':
    'Hiện dần / Mờ dần quyết định thời gian chuyển dòng.',

  // Welcome screen
  'Browse YouTube': 'Duyệt YouTube',
  'Import audio': 'Nhập âm thanh',
  'Import video': 'Nhập video',
  'Import lyrics / MIDI': 'Nhập lời / MIDI',
  'Open project file': 'Mở tệp dự án',
  'Start from an empty timeline': 'Bắt đầu với dòng thời gian trống',
  'Search, preview and download audio or video': 'Tìm, xem trước và tải âm thanh hoặc video',
  'Use a clip as the background': 'Dùng đoạn phim làm nền',
  'A .mukara project file saved anywhere': 'Tệp dự án .mukara đã lưu ở bất kỳ đâu',
  'Make synced karaoke lyrics from any song — on this computer, offline.':
    'Tạo lời karaoke khớp nhạc cho mọi bài hát — ngay trên máy này, không cần mạng.',
  Projects: 'Dự án',
  Discard: 'Bỏ',
  Restore: 'Khôi phục',
  'Continue editing': 'Tiếp tục sửa',
  Open: 'Mở',
  Untitled: 'Chưa đặt tên',
  saved: 'đã lưu',
  'not saved yet': 'chưa lưu',
  'Delete this saved project': 'Xoá dự án đã lưu này',
  'No saved projects yet': 'Chưa có dự án nào được lưu',
  'Nothing is uploaded: audio, video and lyrics stay on this machine. In the desktop app, YouTube downloads are saved to your Downloads folder.':
    'Không có gì bị tải lên: âm thanh, video và lời nằm trên máy này. Trong bản desktop, video tải từ YouTube được lưu vào thư mục Downloads.',
  'Projects are stored on this computer. Saved projects keep their audio and background embedded, so they reopen fully offline.':
    'Dự án được lưu trên máy này. Bản đã lưu giữ cả âm thanh và nền nên mở lại được khi không có mạng.',

  // Welcome home screen: bubble, clock and project covers
  'Come back': 'Quay lại',
  'Check update': 'Kiểm tra cập nhật',
  Github: 'Github',
  'Checking…': 'Đang kiểm tra…',
  'Checking for updates…': 'Đang kiểm tra cập nhật…',
  'Change cover': 'Đổi ảnh bìa',
  'Cover picture': 'Ảnh bìa',
  'Paste a YouTube link to take the video cover, or pick an image file on this computer.':
    'Dán liên kết YouTube để lấy ảnh bìa video, hoặc chọn tệp ảnh trên máy này.',
  'Use YouTube cover': 'Lấy ảnh bìa YouTube',
  'Choose image file…': 'Chọn tệp ảnh…',
  'Use default cover': 'Dùng ảnh bìa mặc định',
  'That link is not a YouTube video.': 'Liên kết đó không phải video YouTube.',
  'Cover updated.': 'Đã đổi ảnh bìa.',
  'Could not update the cover.': 'Không đổi được ảnh bìa.',
  'That saved project is gone.': 'Dự án đã lưu đó không còn nữa.',

  // Dialogs and shared buttons
  'Paste lyrics': 'Dán lời',
  Cancel: 'Huỷ',
  Import: 'Nhập',
  Close: 'Đóng',
  'One lyric line per row. Timing is generated automatically.':
    'Mỗi hàng một dòng lời. Thời gian được tạo tự động.',
  'One lyric line per row. Lines stay off the timeline until you time them (Record, Line tap or a typed time). Check “Spread across the audio” to place them evenly right away.':
    'Mỗi hàng một dòng lời. Các dòng chưa vào timeline cho tới khi được canh giờ (Record, Line tap hoặc gõ giờ). Tích “Dàn đều theo âm thanh” để rải đều các dòng ngay.',
  'Spread across the audio': 'Dàn đều theo âm thanh',
  'Append to existing lines': 'Nối vào các dòng đã có',
  Shortcuts: 'Phím tắt',
  'Rendering video…': 'Đang kết xuất video…',
  'Separate vocals and instrumental': 'Tách giọng và nhạc nền',
  Separator: 'Bộ tách',
  'Choose model file…': 'Chọn tệp mô hình…',
  'Separate track': 'Tách bản nhạc',
  Vocals: 'Giọng hát',
  Instrumental: 'Nhạc nền',
  'Use this track': 'Dùng bản này',
  'Open folder': 'Mở thư mục',
  'Loading…': 'Đang tải…',
  'Loading image…': 'Đang tải ảnh…',
  'Loading video…': 'Đang tải video…',
  'Starting…': 'Đang bắt đầu…',
  'No results.': 'Không có kết quả.',
  'Search failed.': 'Tìm kiếm thất bại.',
  'Download failed.': 'Tải xuống thất bại.',

  // YouTube dialog
  'Search YouTube, or paste a video / playlist link…':
    'Tìm trên YouTube, hoặc dán liên kết video / danh sách phát…',
  'Searching…': 'Đang tìm…',
  Search: 'Tìm',
  'Choose yt-dlp.exe…': 'Chọn tệp yt-dlp.exe…',
  'Audio (karaoke track)': 'Âm thanh (bản karaoke)',
  'Video (background)': 'Video (nền)',
  Format: 'Định dạng',
  Quality: 'Chất lượng',
  Highest: 'Cao nhất',
  'Use as audio': 'Dùng làm âm thanh',
  'Use as background video': 'Dùng làm video nền',
  'Pick a result to preview and download it.': 'Chọn một kết quả để xem trước và tải.',

  // Community lyrics (YouTube dialog)
  'Community synced lyrics': 'Lời đồng bộ từ cộng đồng',
  'Song or artist to look up…': 'Tên bài hoặc ca sĩ cần tìm…',
  'Find lyrics': 'Tìm lời',
  'Searching lyrics…': 'Đang tìm lời…',
  'Preview ▸': 'Xem trước ▸',
  'Syllable sync': 'Khớp âm tiết',
  'Word sync': 'Khớp từng từ',
  'Line sync': 'Khớp từng dòng',
  'Plain text': 'Chữ thường (chưa khớp)',
  'Optional: get community synced lyrics for this video from Unison, Better Lyrics, BiniLyrics or LRCLIB, preview them over the YouTube player and import them into the project.':
    'Tùy chọn: lấy lời đồng bộ từ cộng đồng cho video này từ Unison, Better Lyrics, BiniLyrics hoặc LRCLIB, xem trước trên trình phát YouTube rồi nhập vào dự án.',
  'Pick at least one lyrics source.': 'Chọn ít nhất một nguồn lời.',
  'No lyrics found. Edit the song / artist text and try again.':
    'Không tìm thấy lời. Sửa tên bài / ca sĩ rồi thử lại.',
  'Lyrics search failed.': 'Tìm lời thất bại.',
  'That source did not return lyrics text.': 'Nguồn đó không trả về nội dung lời.',
  'Could not read the lyrics in that result.': 'Không đọc được lời trong kết quả đó.',
  'Could not load those lyrics.': 'Không tải được lời đó.',
  '← Browse YouTube': '← Duyệt YouTube',
  'Use these lyrics': 'Dùng lời này',
  'Importing…': 'Đang nhập…',
  'Loading lyrics…': 'Đang tải lời…',
  'No lyrics to preview.': 'Không có lời để xem trước.',
  'Jump to this line': 'Nhảy tới dòng này',
  Play: 'Phát',
  Pause: 'Tạm dừng',
  'Lyrics from': 'Lời từ',
  '· submitted by': '· gửi bởi',
  'Preview layout': 'Bố cục xem trước',
  'Video + lyrics': 'Video + lời',
  Subtitles: 'Phụ đề',
  'Music player': 'Trình phát nhạc',
  Resolution: 'Độ phân giải',
  Auto: 'Tự động',

  // Timeline toolbar
  Timeline: 'Dòng thời gian',
  'Zoom out': 'Thu nhỏ',
  'Zoom in': 'Phóng to',
  Fit: 'Vừa khung',
  'Sync:': 'Bắt nhịp:',
  'Line tap': 'Theo dòng',
  'Word tap': 'Theo âm tiết',
  'Tap (Enter)': 'Bắt nhịp (Enter)',
  'Record sync': 'Đồng bộ bằng Record',
  'Record sync from the selected line: press Space for each word; at the end of the line, hold Space and release when the line ends':
    'Ghi đồng bộ từ dòng đã chọn: nhấn Space cho từng từ; cuối dòng thì giữ Space, hát hết câu mới nhả ra.',
  'Choose a song': 'Chọn bản nhạc',
  'Choose a song first: click the music note (or File → Import audio).':
    'Hãy chọn bản nhạc trước: bấm nút nốt nhạc (hoặc Tệp → Nhập âm thanh).',
  'Add or paste lyrics first.': 'Hãy thêm hoặc dán lời trước.',
  'That line has no words to sync.': 'Dòng này không có chữ để đồng bộ.',
  'Recording stopped.': 'Đã dừng ghi.',
  'The song ended before the sync finished.': 'Bài hát đã hết trước khi đồng bộ xong.',
  'Select the first line, press Record, then press Space for each word as you hear it; hold Space at the end of the line.':
    'Chọn dòng đầu tiên, bấm Record, rồi nhấn Space cho từng từ khi nghe tới; cuối dòng thì giữ Space, hát hết câu mới nhả ra.',
  'Auto spread': 'Dàn đều',
  Syllables: 'Âm tiết',
  'Melody:': 'Giai điệu:',
  'Press Enter to stamp the line start at the playhead':
    'Nhấn Enter để đóng dấu điểm bắt đầu dòng tại vị trí phát',
  'Press Enter to stamp each syllable of the selected line':
    'Nhấn Enter để đóng dấu từng âm tiết của dòng đã chọn',
  'Spread all lines evenly over the audio': 'Dàn đều mọi dòng theo âm thanh',
  'Give every syllable of the selected line its own timing':
    'Gán thời gian riêng cho từng âm tiết của dòng đã chọn',
  'Which MIDI channel is drawn over the waveform': 'Kênh MIDI nào được vẽ trên dạng sóng',
  'Drag blocks to retime · edges to trim · wheel to zoom':
    'Kéo khối để đổi thời gian · kéo mép để cắt · lăn chuột để phóng',

  // AI auto sync
  'AI auto sync lyrics': 'AI đồng bộ lời tự động',
  'AI lyric sync works in the desktop app, where it can run the speech engine on this machine.':
    'AI đồng bộ lời chỉ chạy trong bản desktop, nơi có thể chạy bộ nhận dạng giọng nói ngay trên máy này.',
  'Load an audio track first, then come back to sync the lyrics.':
    'Hãy nạp một bản nhạc trước rồi quay lại đồng bộ lời.',
  'Paste lyrics to sync': 'Dán lời có sẵn để đồng bộ',
  'Audio → text': 'Chuyển âm thanh thành lời',
  'Paste the lyrics, one line per row. The AI listens to the audio and puts every word on its time.':
    'Dán lời, mỗi hàng một dòng. AI nghe âm thanh và đặt thời gian cho từng từ.',
  'The AI listens to the audio and writes the timed lyrics for you. Use it when you have no lyrics text yet.':
    'AI nghe âm thanh và tự viết lời kèm thời gian. Dùng khi bạn chưa có lời.',
  'Speech engine:': 'Bộ nhận dạng giọng nói:',
  'No speech engine was found. Install Subtitle Edit (its Whisper tool, faster-whisper-xxl.exe) or choose the .exe here.':
    'Không tìm thấy bộ nhận dạng giọng nói. Hãy cài Subtitle Edit (công cụ Whisper, faster-whisper-xxl.exe) hoặc chọn tệp .exe tại đây.',
  Model: 'Mô hình',
  installed: 'đã cài',
  download: 'tải về',
  'Choose engine…': 'Chọn bộ nhận dạng…',
  'Models marked “download” are fetched on first use (an internet connection is needed). Vietnamese is the default language.':
    'Mô hình ghi “tải về” sẽ được tải trong lần dùng đầu (cần mạng). Ngôn ngữ mặc định là tiếng Việt.',
  'The track stays on this computer: the speech model runs locally. The result replaces the lyrics in this project.':
    'Bản nhạc vẫn nằm trên máy này: mô hình giọng nói chạy cục bộ. Kết quả sẽ thay thế lời hiện tại của dự án.',
  'Auto detect': 'Tự nhận diện ngôn ngữ',
  'Sync lyrics with AI': 'Đồng bộ lời bằng AI',
  'Transcribe with AI': 'Chuyển âm thanh thành lời bằng AI',
  'Sync result': 'Kết quả đồng bộ',
  Transcription: 'Lời nhận dạng được',
  'AI can mishear words. Check the timing after applying and fix any wrong line by hand.':
    'AI có thể nghe nhầm từ. Hãy kiểm tra thời gian sau khi áp dụng và sửa tay dòng nào sai.',
  'Apply to project': 'Áp dụng vào dự án',
  'Nothing to sync yet. Paste the lyrics first.': 'Chưa có lời để đồng bộ. Hãy dán lời trước.',
  'AI could not match any lyric word to the audio. Check that the audio matches the lyrics, or use Audio → text instead.':
    'AI không khớp được từ nào trong lời với âm thanh. Hãy kiểm tra nhạc và lời có cùng bài không, hoặc dùng Chuyển âm thanh thành lời.',
  'The AI did not hear any words in this audio.': 'AI không nghe được từ nào trong âm thanh này.',
  'The speech engine heard no words in this audio.': 'Bộ nhận dạng không nghe được từ nào trong âm thanh này.',
  'Could not start the AI sync.': 'Không bắt đầu được đồng bộ bằng AI.',
  'AI sync failed.': 'Đồng bộ bằng AI thất bại.',
  'AI sync cancelled.': 'Đã huỷ đồng bộ bằng AI.',
  'The AI result could not be read.': 'Không đọc được kết quả của AI.',
  'The speech engine was not found. Install Subtitle Edit (Whisper) or choose faster-whisper-xxl.exe.':
    'Không tìm thấy bộ nhận dạng giọng nói. Hãy cài Subtitle Edit (Whisper) hoặc chọn faster-whisper-xxl.exe.',
  'Unknown speech model.': 'Mô hình giọng nói không hợp lệ.',
  'Unknown language.': 'Ngôn ngữ không hợp lệ.',
  'Load an audio track first.': 'Hãy nạp một bản nhạc trước.',
  'Listening to the audio…': 'Đang nghe âm thanh…',
  'Reading the result…': 'Đang đọc kết quả…',

  // Preview stage
  'Import lyrics to get started': 'Nhập lời để bắt đầu',
  'File → Import Lyrics (SRT / LRC / TTML / TXT) or paste them':
    'Tệp → Nhập lời (SRT / LRC / TTML / TXT) hoặc dán lời',
};

/** Phrases that carry numbers, so a plain lookup would never match. */
const RULES: { test: RegExp; out: string }[] = [
  { test: /^Lyrics \((\d+)\)$/, out: 'Lời bài hát ($1)' },
  { test: /^Loading the (.+) speech model…$/, out: 'Đang nạp mô hình giọng nói $1…' },
  { test: /^Downloading the (.+) speech model…$/, out: 'Đang tải mô hình giọng nói $1…' },
  { test: /^(\d+) lines · (\d+) syllables$/, out: '$1 dòng · $2 âm tiết' },
  { test: /^matched (\d+)\/(\d+) words \((\d+)%\)$/, out: 'khớp $1/$2 từ ($3%)' },
    { test: /^AI synced (\d+) lines — check the timing and fine-tune if needed\.$/, 
    out: 'AI đã đồng bộ $1 dòng — hãy kiểm tra thời gian và chỉnh lại nếu cần.',
  },
  {
    test: /^Line (\d+)\/(\d+) · Word (\d+)\/(\d+): press Space when you hear it\.$/,
    out: 'Dòng $1/$2 · Từ $3/$4: nhấn Space khi nghe tới.',
  },
  {
    test: /^Line (\d+)\/(\d+) · Last word \((\d+)\/(\d+)\): press and hold Space, release when the line ends\.$/,
    out: 'Dòng $1/$2 · Từ cuối ($3/$4): giữ Space, hát hết câu mới nhả ra.',
  },
  {
    test: /^Line (\d+)\/(\d+) · Hold Space until the line ends, then release\.$/,
    out: 'Dòng $1/$2 · Giữ Space đến hết câu rồi nhả ra.',
  },
  { test: /^Recording stopped — (\d+) lines? timed\.$/, out: 'Đã dừng ghi — đã canh giờ $1 dòng.' },
  {
    test: /^Synced (\d+) lines? — check the timing and fine-tune if needed\.$/,
    out: 'Đã đồng bộ $1 dòng — hãy kiểm tra thời gian và chỉnh lại nếu cần.',
  },
  { test: /^The speech engine exited with code (\d+)\.$/, out: 'Bộ nhận dạng giọng nói dừng với mã $1.' },
  { test: /^Row (\d+)$/, out: 'Hàng $1' },
  { test: /^(\d+)×(\d+) \(custom\)$/, out: '$1×$2 (tuỳ chỉnh)' },
  {
    test: /^Lyric row (\d) — click to move this line to row (\d)$/,
    out: 'Hàng lời $1 — nhấn để chuyển dòng này sang hàng $2',
  },
  { test: /^Ch (\d+) · (.*) \((\d+) notes\)$/, out: 'Kênh $1 · $2 ($3 nốt)' },
  { test: /^today (.+)$/, out: 'hôm nay $1' },
  { test: /^(.+): (\d+) results?$/, out: '$1: $2 kết quả' },
  { test: /^(.+): No match$/, out: '$1: không có kết quả' },
  { test: /^(.+) · Syllable sync$/, out: '$1 · Khớp âm tiết' },
  { test: /^(.+) · Word sync$/, out: '$1 · Khớp từng từ' },
  { test: /^(.+) · Line sync$/, out: '$1 · Khớp từng dòng' },
  { test: /^(.+) · Plain text$/, out: '$1 · Chữ thường (chưa khớp)' },
  { test: /^Imported (\d+) lines from (.+)\.$/, out: 'Đã nhập $1 dòng từ $2.' },
  { test: /^Line moved to lyric row (\d)\.$/, out: 'Đã chuyển dòng sang hàng lời $1.' },
  {
    test: /^Saved “(.+)” to My projects and to a save file\.$/,
    out: 'Đã lưu “$1” vào Dự án của tôi và vào một tệp lưu.',
  },
  { test: /^Saved “(.+)” to My projects\.$/, out: 'Đã lưu “$1” vào Dự án của tôi.' },
  { test: /^Saved “(.+)” to a save file\.$/, out: 'Đã lưu “$1” vào một tệp lưu.' },
  {
    test: /^You are using the latest version \((.+)\)\.$/,
    out: 'Bạn đang dùng phiên bản mới nhất ($1).',
  },
  {
    test: /^New version (.+) is available — opening the download page\.$/,
    out: 'Đã có phiên bản mới $1 — đang mở trang tải về.',
  },
  {
    test: /^Could not check for updates: GitHub has no release yet$/,
    out: 'Không kiểm tra được cập nhật: GitHub chưa có bản phát hành nào.',
  },
  { test: /^Could not check for updates: (.+)$/, out: 'Không kiểm tra được cập nhật: $1.' },
];

function lookup(core: string): string | null {
  const exact = VI[core];
  if (exact) return exact;
  for (const rule of RULES) {
    const m = core.match(rule.test);
    if (m) return rule.out.replace(/\$(\d)/g, (_, d: string) => m[Number(d)] ?? '');
  }
  return null;
}

/** Translate one visible string, keeping its leading/trailing space and any ✓ tick. */
function translateValue(value: string): string | null {
  const core = value.trim();
  if (!core) return null;
  const ticked = core.startsWith('✓ ');
  const body = ticked ? core.slice(2) : core;
  const hit = lookup(body);
  if (!hit) return null;
  const lead = value.slice(0, value.indexOf(core));
  const trail = value.slice(value.indexOf(core) + core.length);
  return `${lead}${ticked ? '✓ ' : ''}${hit}${trail}`;
}

/* -------------------------------------------------------------- page pass */

const sourceText = new WeakMap<Text, string>();
const sourceAttrs = new WeakMap<Element, Map<string, string>>();
const ATTRS = ['title', 'placeholder', 'aria-label'];

/** Vietnamese → English, so a page already showing Vietnamese can go back. */
const EN_BY_VI = new Map(Object.entries(VI).map(([en, vi]) => [vi, en]));

function reverseLookup(value: string): string | null {
  const core = value.trim();
  if (!core) return null;
  const ticked = core.startsWith('✓ ');
  const en = EN_BY_VI.get(ticked ? core.slice(2) : core);
  if (!en) return null;
  const lead = value.slice(0, value.indexOf(core));
  const trail = value.slice(value.indexOf(core) + core.length);
  return `${lead}${ticked ? '✓ ' : ''}${en}${trail}`;
}

/** The English text behind a value, whatever earlier passes did to it. */
function sourceOf(value: string, known: string | undefined): string {
  let source = known === undefined ? value : known;
  if (known !== undefined) {
    // React wrote a new string into the same node.
    if (value !== known && value !== translateValue(known)) source = value;
  }
  return reverseLookup(source) ?? source;
}

function rewriteText(node: Text): boolean {
  const value = node.nodeValue ?? '';
  if (!value.trim()) return false;
  const source = sourceOf(value, sourceText.get(node));
  sourceText.set(node, source);
  const next = lang === 'vi' ? (translateValue(source) ?? source) : source;
  if (node.nodeValue === next) return false;
  node.nodeValue = next;
  return true;
}

function rewriteAttrs(el: Element): boolean {
  let map = sourceAttrs.get(el);
  let changed = false;
  for (const name of ATTRS) {
    const value = el.getAttribute(name);
    if (value == null || !value.trim()) continue;
    if (!map) {
      map = new Map();
      sourceAttrs.set(el, map);
    }
    const source = sourceOf(value, map.get(name));
    map.set(name, source);
    const next = lang === 'vi' ? (translateValue(source) ?? source) : source;
    if (next !== value) {
      el.setAttribute(name, next);
      changed = true;
    }
  }
  return changed;
}

function walk(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    rewriteText(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) rewriteAttrs(root as Element);
  let child = root.firstChild;
  while (child) {
    const next = child.nextSibling;
    walk(child);
    child = next;
  }
}

let observer: MutationObserver | null = null;
let observing = false;

/**
 * Our own writes fire the observer again. Stop watching while the page is
 * rewritten, or the same text would be queued over and over.
 */
function suspend(): void {
  if (observer && observing) {
    observer.disconnect();
    observing = false;
  }
}

function resume(): void {
  if (!observer || observing || !document.body) return;
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  });
  observing = true;
}

/**
 * A language change rebuilds nothing, so watch the page and translate whatever
 * React writes later (menus, toasts, dialogs).
 */
function ensureObserver(): void {
  if (observer || typeof MutationObserver === 'undefined') return;
  observer = new MutationObserver((records) => {
    suspend();
    for (const record of records) {
      if (record.type === 'characterData') {
        if (record.target.nodeType === Node.TEXT_NODE) rewriteText(record.target as Text);
      } else if (record.type === 'attributes') {
        if (record.target.nodeType === Node.ELEMENT_NODE) rewriteAttrs(record.target as Element);
      } else {
        record.addedNodes.forEach((node) => walk(node));
      }
    }
    resume();
  });
  resume();
}

/** Translate the whole page into the current language (idempotent). */
export function applyLanguage(): void {
  if (typeof document === 'undefined' || !document.body) return;
  document.documentElement.lang = lang === 'vi' ? 'vi' : 'en';
  ensureObserver();
  suspend();
  walk(document.body);
  resume();
}

/** Translate one string in code (toasts, window.confirm texts). */
export function t(text: string): string {
  return lang === 'vi' ? (translateValue(text) ?? text) : text;
}
