import type { Lang } from '@/lib/content/types'

/** Short UI chrome labels only. Page content always comes from the READMEs. */
export type UiKey =
  | 'explorer'
  | 'openEditors'
  | 'downloadCv'
  | 'live'
  | 'repository'
  | 'viewOnGitHub'
  | 'workflowSummary'
  | 'workflowRuns'
  | 'workflowBadgeAlt'
  | 'language'
  | 'closeTab'
  | 'notFound'
  | 'backHome'
  | 'pageHome'
  | 'pageProjects'
  | 'pageExperience'
  | 'pageSkills'
  | 'education'
  | 'languages'
  | 'certifications'
  | 'links'
  | 'skillsMatrix'
  | 'contact'
  | 'techStack'
  | 'techGroups'
  | 'screenshots'
  | 'openImage'
  | 'closeImage'
  | 'previousImage'
  | 'nextImage'
  | 'backToProjects'
  | 'openDashboard'
  | 'dashboardBadge'
  | 'previousAnalysis'
  | 'nextAnalysis'
  | 'outline'
  | 'timeline'
  | 'outlineEmpty'
  | 'timelineEmpty'
  | 'spaces'
  | 'noProblems'
  | 'pageCv'
  | 'summary'
  | 'downloadPdf'
  | 'printCv'
  | 'navAbout'
  | 'navExperience'
  | 'navSkills'
  | 'navProjects'
  | 'navContact'
  | 'folderWorks'
  | 'folderBi'
  | 'folderCertifications'
  | 'activityBar'
  | 'actExplorer'
  | 'actSearch'
  | 'actSourceControl'
  | 'actRunDebug'
  | 'actExtensions'
  | 'actGithub'
  | 'actAccounts'
  | 'actSettings'
  | 'searchPlaceholder'
  | 'noResults'
  | 'toggleSidebar'
  | 'togglePanel'
  | 'toggleSecondarySidebar'
  | 'minimize'
  | 'restore'
  | 'closeWindow'
  | 'portfolio'
  | 'menuBar'
  | 'scripts'
  | 'scriptsEmpty'
  | 'goLive'
  | 'openChanges'
  | 'splitEditor'
  | 'moreActions'
  | 'scrollDown'
  | 'switchToEn'
  | 'switchToVi'
  | 'openOriginal'
  | 'pdfFallback'
  | 'openPdf'
  | 'resizeExplorer'
  | 'skillsNo'
  | 'skillsCategory'
  | 'skillsTools'
  | 'readmeEnglishOnly'
  | 'formName'
  | 'formEmail'
  | 'formPhone'
  | 'formReachHint'
  | 'formNoContact'
  | 'formBadEmail'
  | 'formBadPhone'
  | 'formCompany'
  | 'formMessage'
  | 'formOptional'
  | 'formNamePlaceholder'
  | 'formEmailPlaceholder'
  | 'formPhonePlaceholder'
  | 'formCompanyPlaceholder'
  | 'formMessagePlaceholder'
  | 'formSend'
  | 'formSending'
  | 'formSent'
  | 'formTestMode'
  | 'formError'
  | 'formInvalid'
  | 'formTooFast'
  | 'formStale'
  | 'formRateLimited'
  | 'formFallback'
  | 'formTitle'
  | 'formOrEmail'
  | 'authLogin'
  | 'authLogout'
  | 'authChangePassword'
  | 'authAccount'
  | 'authDialogLogin'
  | 'authDialogPassword'
  | 'authUser'
  | 'authUserPlaceholder'
  | 'authPassword'
  | 'authNewPassword'
  | 'authConfirmPassword'
  | 'authSubmitLogin'
  | 'authSubmitPassword'
  | 'authWorking'
  | 'authCancel'
  | 'authErrMissing'
  | 'authErrInvalid'
  | 'authErrRateLimit'
  | 'authErrNetwork'
  | 'authErrUnconfirmed'
  | 'authErrGeneric'
  | 'authErrShort'
  | 'authErrMismatch'
  | 'authErrSame'
  | 'authErrWeak'
  | 'authErrReauth'
  | 'authPasswordChanged'
  | 'authClose'
  | 'cvColour'
  | 'cvColourTitle'
  | 'cvColourDefault'
  | 'cvColourCustom'
  | 'cvColourHex'
  | 'cvColourReset'
  | 'cvColourLowContrast'
  | 'cvColourSaving'
  | 'cvColourSaved'
  | 'cvColourSaveError'
  | 'cvColourNote'
  | 'ideCurrentFile'
  | 'ideAgentManager'
  | 'ideRun'
  | 'ideDebug'
  | 'ideAgentWorking'
  | 'chatTitle'
  | 'chatOpen'
  | 'chatOpenGpt'
  | 'chatClose'
  | 'chatGreeting'
  | 'chatSuggest1'
  | 'chatSuggest2'
  | 'chatSuggest3'
  | 'chatPlaceholder'
  | 'chatMessage'
  | 'chatSend'
  | 'chatUnavailable'
  | 'chatRateLimited'
  | 'chatError'

/** Every label is a string, except the title bar's menu row, which is a list of menu names. */
export type UiStrings = Record<Exclude<UiKey, 'menuBar' | 'techGroups'>, string> & {
  menuBar: readonly string[]
  /** In `TechGroupId` order: languages, frameworks, databases, infrastructure, data, more. */
  techGroups: readonly string[]
}

const STRINGS: Record<Lang, UiStrings> = {
  en: {
    explorer: 'Explorer',
    openEditors: 'Open editors',
    downloadCv: 'Download CV',
    live: 'Live',
    repository: 'Repository',
    viewOnGitHub: 'View on GitHub',
    workflowSummary: "Runs on every push: syncs this site's content from GitHub, lints, runs the test suite and builds every page. Green means the commit is safe to deploy.",
    workflowRuns: 'All runs on GitHub',
    workflowBadgeAlt: 'Status of the latest run on main',
    language: 'Language',
    closeTab: 'Close',
    notFound: 'File not found',
    backHome: 'Open About Me',
    pageHome: 'Home',
    pageProjects: 'Projects',
    pageExperience: 'Experience',
    pageSkills: 'Skills',
    education: 'Education',
    languages: 'Languages',
    certifications: 'Certifications',
    links: 'Links',
    skillsMatrix: 'Tech skills',
    contact: 'Contact',
    techStack: 'Tech stack',
    techGroups: ['Languages', 'Frameworks', 'Databases', 'Infrastructure', 'Data & automation', 'More'],
    screenshots: 'Screenshots',
    openImage: 'Enlarge screenshot',
    closeImage: 'Close',
    previousImage: 'Previous screenshot',
    nextImage: 'Next screenshot',
    backToProjects: 'All projects',
    openDashboard: 'Open interactive dashboard',
    dashboardBadge: 'Interactive dashboard',
    previousAnalysis: 'Previous',
    nextAnalysis: 'Next',
    outline: 'Outline',
    timeline: 'Timeline',
    outlineEmpty: 'The active editor cannot provide outline information.',
    timelineEmpty: 'The active editor cannot provide timeline information.',
    spaces: 'Spaces: 2',
    noProblems: 'No problems',
    pageCv: 'CV',
    summary: 'Summary',
    downloadPdf: 'Download PDF',
    printCv: 'Print / Save as PDF',
    navAbout: 'About Me',
    navExperience: 'Work Experience',
    navSkills: 'Skills',
    navProjects: 'Projects',
    navContact: 'Contact Me',
    folderWorks: 'My works',
    folderBi: 'BI projects',
    folderCertifications: 'Certifications',
    activityBar: 'Activity bar',
    actExplorer: 'Explorer',
    actSearch: 'Search – find a skill or project',
    actSourceControl: 'Source Control – github.com/voanhduy1710',
    actRunDebug: 'Run and Debug – live projects',
    actExtensions: 'Extensions – tech stack',
    actGithub: 'GitHub',
    actAccounts: 'Accounts – LinkedIn · Email · Download CV · Log in',
    actSettings: 'Settings – EN / VI',
    searchPlaceholder: 'Filter by name',
    noResults: 'No matching files.',
    toggleSidebar: 'Toggle Primary Side Bar',
    togglePanel: 'Toggle Panel',
    toggleSecondarySidebar: 'Toggle Secondary Side Bar',
    minimize: 'Minimize',
    restore: 'Restore',
    closeWindow: 'Close',
    portfolio: 'Portfolio',
    menuBar: ['File', 'Edit', 'Selection', 'View', 'Go', 'Run', 'Terminal', 'Help'],
    scripts: 'Scripts',
    scriptsEmpty: 'No scripts found.',
    goLive: 'Go Live',
    openChanges: 'Open Changes',
    splitEditor: 'Split Editor Right',
    moreActions: 'More Actions',
    scrollDown: 'Scroll down',
    switchToEn: 'Switch to English',
    switchToVi: 'Switch to Tiếng Việt',
    openOriginal: 'Open original',
    pdfFallback: 'This browser cannot show the PDF here.',
    openPdf: 'Open the PDF',
    resizeExplorer: 'Resize explorer',
    skillsNo: '№',
    skillsCategory: 'Category',
    skillsTools: 'Tech & Tools',
    // The repo READMEs are English: no note needed on the English page.
    readmeEnglishOnly: '',
    formName: 'Name',
    formEmail: 'Email',
    formPhone: 'Phone number',
    formReachHint: 'Leave an email or a phone number, whichever you prefer',
    formNoContact: 'Please leave an email or a phone number, so I can get back to you.',
    formBadEmail: 'This email does not look right. Example: you@example.com',
    formBadPhone: 'This phone number does not look right. Use 8 to 15 digits, for example 0912 345 678 or +84 912 345 678.',
    formCompany: 'Company',
    formMessage: 'Message',
    formOptional: 'optional',
    formNamePlaceholder: 'Your name',
    formEmailPlaceholder: 'you@example.com',
    formPhonePlaceholder: '+84 912 345 678',
    formCompanyPlaceholder: 'Where you work',
    formMessagePlaceholder: 'Leave a message',
    formSend: 'Send',
    formSending: 'Sending…',
    formSent: 'Thanks! Your message was sent. I will get back to you soon.',
    formTestMode: 'Test copy of the site: the form works, but nothing was sent.',
    formError: 'Sorry, the message could not be sent. Please try again later.',
    formInvalid: 'Please check the fields: a name, an email or a phone number, and a message of 10–2000 characters (at most 2 links).',
    formTooFast: 'That was quick! Please wait a few seconds and send again.',
    formStale: 'This page has been open too long. Please reload the page and send again.',
    formRateLimited: 'Too many messages from your network. Please try again in a few minutes.',
    formFallback: 'The contact form is not available right now. Email me directly:',
    formTitle: 'Send a message',
    formOrEmail: 'Or email me directly:',
    authLogin: 'Log in',
    authLogout: 'Log out',
    authChangePassword: 'Change password',
    authAccount: 'Signed in as',
    authDialogLogin: 'Log in',
    authDialogPassword: 'Change password',
    authUser: 'Email or username',
    authUserPlaceholder: 'voanhduy1710',
    authPassword: 'Password',
    authNewPassword: 'New password',
    authConfirmPassword: 'Repeat new password',
    authSubmitLogin: 'Log in',
    authSubmitPassword: 'Change password',
    authWorking: 'Please wait…',
    authCancel: 'Cancel',
    authErrMissing: 'Enter your email (or username) and password.',
    authErrInvalid: 'Wrong username/email or password.',
    authErrRateLimit: 'Too many attempts. Please wait a few minutes and try again.',
    authErrNetwork: 'Could not reach the login server. Check your connection and try again.',
    authErrUnconfirmed: 'This account is not confirmed yet.',
    authErrGeneric: 'Something went wrong. Please try again.',
    authErrShort: 'The new password must have at least 12 characters.',
    authErrMismatch: 'The two passwords do not match.',
    authErrSame: 'The new password must be different from the current one.',
    authErrWeak: 'That password is too weak. Choose a longer, less common one.',
    authErrReauth: 'Please log out, log in again and then change the password.',
    authPasswordChanged: 'Password changed.',
    authClose: 'Close',
    cvColour: 'Colour',
    cvColourTitle: 'CV accent colour',
    cvColourDefault: 'default',
    cvColourCustom: 'Custom colour',
    cvColourHex: 'Hex colour',
    cvColourReset: 'Reset to Pine (default)',
    cvColourLowContrast: 'Low contrast on white ({ratio}:1, below 4.5:1): text in this colour may be hard to read.',
    cvColourSaving: 'Saving…',
    cvColourSaved: 'Saved to your account.',
    cvColourSaveError: 'Applied here, but could not be saved to your account.',
    cvColourNote: 'Only you see this colour; visitors see Pine. Print / Save as PDF uses it.',
    ideCurrentFile: 'Current File',
    ideAgentManager: 'Open Agent Manager',
    ideRun: 'Run',
    ideDebug: 'Debug',
    ideAgentWorking: '1 agent working',
    chatTitle: "Claude",
    chatOpen: "Claude chat",
    chatOpenGpt: "ChatGPT chat",
    chatClose: "Close chat",
    chatGreeting: "Hi! Ask me about Duy's experience, skills or projects.",
    chatSuggest1: "What does Duy work on?",
    chatSuggest2: "Which tools does Duy use for BI?",
    chatSuggest3: "Is Duy open to work?",
    chatPlaceholder: "Ask about Duy…",
    chatMessage: "Message",
    chatSend: "Send",
    chatUnavailable: "The chat is not available right now. Please use the contact details instead.",
    chatRateLimited: "Too many questions at once. Please wait a minute and try again.",
    chatError: "Something went wrong. Please try again.",
  },
  vi: {
    explorer: 'Trình duyệt tệp',
    openEditors: 'Tệp đang mở',
    downloadCv: 'Tải CV',
    live: 'Trực tuyến',
    repository: 'Mã nguồn',
    viewOnGitHub: 'Xem trên GitHub',
    workflowSummary: 'Chạy mỗi lần đẩy code: đồng bộ nội dung trang từ GitHub, kiểm tra lint, chạy bộ kiểm thử và build mọi trang. Màu xanh nghĩa là commit sẵn sàng để triển khai.',
    workflowRuns: 'Mọi lần chạy trên GitHub',
    workflowBadgeAlt: 'Trạng thái lần chạy mới nhất trên main',
    language: 'Ngôn ngữ',
    closeTab: 'Đóng',
    notFound: 'Không tìm thấy tệp',
    backHome: 'Mở trang Giới thiệu',
    pageHome: 'Trang chủ',
    pageProjects: 'Dự án',
    pageExperience: 'Kinh nghiệm',
    pageSkills: 'Kỹ năng',
    education: 'Học vấn',
    languages: 'Ngôn ngữ',
    certifications: 'Chứng chỉ',
    links: 'Liên kết',
    skillsMatrix: 'Kỹ năng công nghệ',
    contact: 'Liên hệ',
    techStack: 'Công nghệ',
    techGroups: ['Ngôn ngữ', 'Framework', 'Cơ sở dữ liệu', 'Hạ tầng', 'Dữ liệu & tự động hóa', 'Khác'],
    screenshots: 'Ảnh chụp màn hình',
    openImage: 'Phóng to ảnh',
    closeImage: 'Đóng',
    previousImage: 'Ảnh trước',
    nextImage: 'Ảnh sau',
    backToProjects: 'Tất cả dự án',
    openDashboard: 'Mở dashboard tương tác',
    dashboardBadge: 'Dashboard tương tác',
    previousAnalysis: 'Trước',
    nextAnalysis: 'Tiếp',
    outline: 'Dàn ý',
    timeline: 'Dòng thời gian',
    outlineEmpty: 'Trình soạn thảo hiện tại không có thông tin dàn ý.',
    timelineEmpty: 'Trình soạn thảo hiện tại không có thông tin dòng thời gian.',
    spaces: 'Dấu cách: 2',
    noProblems: 'Không có vấn đề',
    pageCv: 'CV',
    summary: 'Tóm tắt',
    downloadPdf: 'Tải PDF',
    printCv: 'In / Lưu thành PDF',
    navAbout: 'Giới thiệu',
    navExperience: 'Kinh nghiệm làm việc',
    navSkills: 'Kỹ năng',
    navProjects: 'Dự án',
    navContact: 'Liên hệ',
    folderWorks: 'Dự án của tôi',
    folderBi: 'Dự án BI',
    folderCertifications: 'Chứng chỉ',
    activityBar: 'Thanh hoạt động',
    actExplorer: 'Trình duyệt tệp',
    actSearch: 'Tìm kiếm – tìm kỹ năng hoặc dự án',
    actSourceControl: 'Quản lý mã nguồn – github.com/voanhduy1710',
    actRunDebug: 'Chạy và gỡ lỗi – dự án trực tuyến',
    actExtensions: 'Tiện ích mở rộng – công nghệ',
    actGithub: 'GitHub',
    actAccounts: 'Tài khoản – LinkedIn · Email · Tải CV · Đăng nhập',
    actSettings: 'Cài đặt – EN / VI',
    searchPlaceholder: 'Lọc theo tên',
    noResults: 'Không có tệp phù hợp.',
    toggleSidebar: 'Ẩn/hiện thanh bên chính',
    togglePanel: 'Ẩn/hiện bảng',
    toggleSecondarySidebar: 'Ẩn/hiện thanh bên phụ',
    minimize: 'Thu nhỏ',
    restore: 'Khôi phục',
    closeWindow: 'Đóng',
    portfolio: 'Portfolio',
    menuBar: ['Tệp', 'Chỉnh sửa', 'Vùng chọn', 'Xem', 'Đi', 'Chạy', 'Terminal', 'Trợ giúp'],
    scripts: 'Scripts',
    scriptsEmpty: 'Không có script nào.',
    goLive: 'Go Live',
    openChanges: 'Mở thay đổi',
    splitEditor: 'Chia trình soạn thảo',
    moreActions: 'Thêm thao tác',
    scrollDown: 'Cuộn xuống',
    switchToEn: 'Chuyển sang English',
    switchToVi: 'Chuyển sang Tiếng Việt',
    openOriginal: 'Mở bản gốc',
    pdfFallback: 'Trình duyệt này không hiển thị được PDF tại đây.',
    openPdf: 'Mở tệp PDF',
    resizeExplorer: 'Đổi độ rộng explorer',
    skillsNo: '№',
    skillsCategory: 'Danh mục',
    skillsTools: 'Công nghệ & Công cụ',
    readmeEnglishOnly: 'README gốc bằng tiếng Anh',
    formName: 'Họ tên',
    formEmail: 'Email',
    formPhone: 'Số điện thoại',
    formReachHint: 'Để lại email hoặc số điện thoại, tùy bạn',
    formNoContact: 'Vui lòng để lại email hoặc số điện thoại để tôi liên hệ lại với bạn.',
    formBadEmail: 'Email chưa đúng. Ví dụ: ban@example.com',
    formBadPhone: 'Số điện thoại chưa đúng. Hãy nhập 8 đến 15 chữ số, ví dụ 0912 345 678 hoặc +84 912 345 678.',
    formCompany: 'Công ty',
    formMessage: 'Nội dung',
    formOptional: 'không bắt buộc',
    formNamePlaceholder: 'Tên của bạn',
    formEmailPlaceholder: 'ban@example.com',
    formPhonePlaceholder: '0912 345 678',
    formCompanyPlaceholder: 'Nơi bạn làm việc',
    formMessagePlaceholder: 'Để lại lời nhắn',
    formSend: 'Gửi',
    formSending: 'Đang gửi…',
    formSent: 'Cảm ơn bạn! Tin nhắn đã được gửi. Tôi sẽ sớm liên hệ lại với bạn.',
    formTestMode: 'Đây là bản chạy thử: biểu mẫu hoạt động nhưng chưa gửi gì cả.',
    formError: 'Xin lỗi, chưa gửi được tin nhắn. Vui lòng thử lại sau.',
    formInvalid: 'Vui lòng kiểm tra lại: họ tên, email hoặc số điện thoại, và nội dung 10–2000 ký tự (tối đa 2 liên kết).',
    formTooFast: 'Nhanh quá! Vui lòng đợi vài giây rồi gửi lại.',
    formStale: 'Trang đã mở quá lâu. Vui lòng tải lại trang rồi gửi lại.',
    formRateLimited: 'Mạng của bạn đã gửi quá nhiều tin nhắn. Vui lòng thử lại sau vài phút.',
    formFallback: 'Biểu mẫu liên hệ hiện không khả dụng. Hãy email trực tiếp cho tôi:',
    formTitle: 'Gửi tin nhắn',
    formOrEmail: 'Hoặc email trực tiếp cho tôi:',
    authLogin: 'Đăng nhập',
    authLogout: 'Đăng xuất',
    authChangePassword: 'Đổi mật khẩu',
    authAccount: 'Đã đăng nhập:',
    authDialogLogin: 'Đăng nhập',
    authDialogPassword: 'Đổi mật khẩu',
    authUser: 'Email hoặc tên đăng nhập',
    authUserPlaceholder: 'voanhduy1710',
    authPassword: 'Mật khẩu',
    authNewPassword: 'Mật khẩu mới',
    authConfirmPassword: 'Nhập lại mật khẩu mới',
    authSubmitLogin: 'Đăng nhập',
    authSubmitPassword: 'Đổi mật khẩu',
    authWorking: 'Vui lòng đợi…',
    authCancel: 'Hủy',
    authErrMissing: 'Nhập email (hoặc tên đăng nhập) và mật khẩu.',
    authErrInvalid: 'Sai tên đăng nhập/email hoặc mật khẩu.',
    authErrRateLimit: 'Thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.',
    authErrNetwork: 'Không kết nối được máy chủ đăng nhập. Kiểm tra mạng rồi thử lại.',
    authErrUnconfirmed: 'Tài khoản này chưa được xác nhận.',
    authErrGeneric: 'Đã có lỗi xảy ra. Vui lòng thử lại.',
    authErrShort: 'Mật khẩu mới phải có ít nhất 12 ký tự.',
    authErrMismatch: 'Hai mật khẩu không khớp.',
    authErrSame: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
    authErrWeak: 'Mật khẩu quá yếu. Hãy chọn mật khẩu dài hơn, khó đoán hơn.',
    authErrReauth: 'Vui lòng đăng xuất, đăng nhập lại rồi đổi mật khẩu.',
    authPasswordChanged: 'Đã đổi mật khẩu.',
    authClose: 'Đóng',
    cvColour: 'Màu',
    cvColourTitle: 'Màu nhấn của CV',
    cvColourDefault: 'mặc định',
    cvColourCustom: 'Màu tùy chọn',
    cvColourHex: 'Mã màu hex',
    cvColourReset: 'Về màu Pine (mặc định)',
    cvColourLowContrast: 'Độ tương phản trên nền trắng thấp ({ratio}:1, dưới 4.5:1): chữ màu này có thể khó đọc.',
    cvColourSaving: 'Đang lưu…',
    cvColourSaved: 'Đã lưu vào tài khoản.',
    cvColourSaveError: 'Đã áp dụng ở đây nhưng chưa lưu được vào tài khoản.',
    cvColourNote: 'Chỉ bạn thấy màu này; khách xem thấy màu Pine. In / Lưu thành PDF sẽ dùng màu này.',
    ideCurrentFile: 'Tệp hiện tại',
    ideAgentManager: 'Mở Agent Manager',
    ideRun: 'Chạy',
    ideDebug: 'Gỡ lỗi',
    ideAgentWorking: '1 agent đang chạy',
    chatTitle: "Claude",
    chatOpen: "Trò chuyện với Claude",
    chatOpenGpt: "Trò chuyện với ChatGPT",
    chatClose: "Đóng khung chat",
    chatGreeting: "Xin chào! Hãy hỏi tôi về kinh nghiệm, kỹ năng hoặc dự án của Duy.",
    chatSuggest1: "Duy đang làm những gì?",
    chatSuggest2: "Duy dùng công cụ nào cho BI?",
    chatSuggest3: "Duy có đang tìm việc không?",
    chatPlaceholder: "Hỏi về Duy…",
    chatMessage: "Tin nhắn",
    chatSend: "Gửi",
    chatUnavailable: "Chat hiện không khả dụng. Vui lòng dùng thông tin liên hệ.",
    chatRateLimited: "Bạn hỏi quá nhiều cùng lúc. Vui lòng đợi một phút rồi thử lại.",
    chatError: "Đã có lỗi. Vui lòng thử lại.",
  },
}

export function ui(lang: Lang): UiStrings {
  return STRINGS[lang]
}
