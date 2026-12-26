import type { Lang } from '@/lib/content/types'
import type { PanelId, SkillHalf } from './stops'

/** UI labels of the 3D desk (chrome only; facts always come from the READMEs). */
export type DeskStrings = {
  nav: string
  navProjects: string
  navSkills: string
  navCerts: string
  navCv: string
  navContact: string
  /** On the switch itself, and what it does (tooltip and accessible name). */
  to2d: string
  view2d: string
  switchLang: string
  switchLangLabel: string
  loading: string
  loadFailed: string
  deviceFailed: string
  tryAgain: string
  hint: string
  hintTouch: string
  back: string
  /** From one place on the wall to all of it. */
  backWall: string
  close: string
  /** The window's name is the name of the chosen view (lib/desk/views.ts). */
  pins: Record<Exclude<PanelId, 'window' | 'pipelines' | 'languages'>, string>
  panelTitles: Record<Exclude<PanelId, 'window'>, string>
  liveDemo: string
  details: string
  allProjects: string
  openCv: string
  downloadCv: string
  currentWork: string
  dataProjects: string
  skillsMore: string
  githubProfile: string
  newTab: string
  catIdle: string
  catHappy: string
  catHow: string
  catHowTouch: string
  catPet: string
  purrOn: string
  purrOff: string
  certsIntro: string
  certIssuer: string
  certDate: string
  certStatus: string
  certHours: string
  certId: string
  certCourses: string
  certVerify: string
  certPdf: string
  certProgress: string
  certPrev: string
  certNext: string
  certOf: (i: number, n: number) => string
  pipelineSteps: string
  pipelineProof: string
  /** The four close-ups on the wall: names of the skill halves, and the way to the next one. */
  halves: Record<SkillHalf, string>
  places: string
  wallTitle: string
  wallIntro: string
  wallClick: string
  wallTap: string
  placePrev: string
  placeNext: string
  placeOf: (i: number, n: number) => string
  placeSwipe: string
  languagesIntro: string
  editorTitle: string
  editorLoading: string
  editorFailed: string
  editorDetails: string
  editorLess: string
  windowChoose: string
  windowFailed: string
  windowNote: string
  windowNoteVisit: string
  fullProfile: string
  screenProjects: string
  screenOpen: string
}

const en: DeskStrings = {
  nav: 'Go to',
  navProjects: 'Projects',
  navSkills: 'Skills',
  navCerts: 'Certificates',
  navCv: 'CV',
  navContact: 'Contact',
  to2d: '2D',
  view2d: 'View in 2D',
  switchLang: 'VI',
  switchLangLabel: 'Tiếng Việt',
  loading: 'Setting up the desk…',
  loadFailed: 'The 3D view did not finish loading, so this is the 2D view. The connection may be slow or interrupted.',
  deviceFailed: 'The 3D view stopped working in this browser, so this is the 2D view.',
  tryAgain: 'Try again',
  hint: 'Click anything that glows. Drag to look around.',
  hintTouch: 'Tap anything that glows. Drag to look around.',
  back: 'Back to the desk',
  backWall: 'Back to the whole wall',
  close: 'Close',
  pins: { about: 'About me', projects: 'Live demos', skills: 'Skills', certificates: 'Certificates', cv: 'CV', contact: 'Contact', cat: 'The cat' },
  panelTitles: { about: 'About me', projects: 'Projects', skills: 'Skills', pipelines: 'Data pipelines', certificates: 'Certificates', languages: 'Languages', cv: 'CV', contact: 'Contact', cat: 'The cat' },
  liveDemo: 'Live demo',
  details: 'Details',
  allProjects: 'All projects',
  openCv: 'Open the CV page',
  downloadCv: 'Download CV (PDF)',
  currentWork: 'My current role in more detail',
  dataProjects: 'Data analytics projects',
  skillsMore: 'Also in my tech stack',
  githubProfile: 'GitHub profile',
  newTab: 'opens in a new tab',
  catIdle: 'Fast asleep on the desk.',
  catHappy: 'Happy. It pushes its head into the hand.',
  catHow: 'Click it, or move the mouse over it, to stroke it.',
  catHowTouch: 'Tap it, or stroke it with your finger.',
  catPet: 'Pet the cat',
  purrOn: 'Purring: on',
  purrOff: 'Purring: off',
  certsIntro: 'Choose one to see it large.',
  certIssuer: 'Issued by',
  certDate: 'Date',
  certStatus: 'Status',
  certHours: 'Length',
  certId: 'Certificate no.',
  certCourses: 'Courses',
  certVerify: 'Verify online',
  certPdf: 'Open the PDF',
  certProgress: 'Not finished yet, so there is no certificate to show.',
  certPrev: 'Previous certificate',
  certNext: 'Next certificate',
  certOf: (i, n) => `${i} of ${n}`,
  pipelineSteps: 'Step by step',
  pipelineProof: 'In my CV',
  halves: { development: 'Development and cloud', data: 'Data and BI' },
  places: 'On the wall',
  wallTitle: 'What I work with',
  wallIntro: 'Tech skills and two real data pipelines.',
  wallClick: 'Click one to look closer.',
  wallTap: 'Tap one to look closer.',
  placePrev: 'Previous',
  placeNext: 'Next',
  placeOf: (i, n) => `${i} of ${n}`,
  placeSwipe: 'Swipe the wall sideways for the next one.',
  languagesIntro: 'The languages I speak, and how well.',
  editorTitle: 'My profile in a code editor',
  editorLoading: 'Opening the editor…',
  editorFailed: 'The editor did not load. Here is my profile instead.',
  editorDetails: 'Show details',
  editorLess: 'Hide details',
  windowChoose: 'Choose the view',
  windowFailed: 'That view did not load. The one before stays.',
  windowNote: 'Your choice is kept on this device.',
  windowNoteVisit: 'This browser does not let the site save anything, so your choice lasts for this visit.',
  fullProfile: 'Full profile (2D view)',
  screenProjects: 'Live demos',
  screenOpen: 'Open ↗',
}

const vi: DeskStrings = {
  nav: 'Đi tới',
  navProjects: 'Dự án',
  navSkills: 'Kỹ năng',
  navCerts: 'Chứng chỉ',
  navCv: 'CV',
  navContact: 'Liên hệ',
  to2d: '2D',
  view2d: 'Xem bản 2D',
  switchLang: 'EN',
  switchLangLabel: 'English',
  loading: 'Đang bày bàn làm việc…',
  loadFailed: 'Bản 3D chưa tải xong nên đang hiện bản 2D. Có thể mạng chậm hoặc bị ngắt.',
  deviceFailed: 'Bản 3D ngừng chạy trong trình duyệt này nên đang hiện bản 2D.',
  tryAgain: 'Thử lại',
  hint: 'Bấm vào vật đang phát sáng. Kéo để nhìn quanh.',
  hintTouch: 'Chạm vào vật đang phát sáng. Kéo để nhìn quanh.',
  back: 'Quay lại bàn',
  backWall: 'Quay lại toàn bộ bức tường',
  close: 'Đóng',
  pins: { about: 'Giới thiệu', projects: 'Bản demo', skills: 'Kỹ năng', certificates: 'Chứng chỉ', cv: 'CV', contact: 'Liên hệ', cat: 'Chú mèo' },
  panelTitles: { about: 'Giới thiệu', projects: 'Dự án', skills: 'Kỹ năng', pipelines: 'Pipeline dữ liệu', certificates: 'Chứng chỉ', languages: 'Ngôn ngữ', cv: 'CV', contact: 'Liên hệ', cat: 'Chú mèo' },
  liveDemo: 'Bản demo',
  details: 'Chi tiết',
  allProjects: 'Tất cả dự án',
  openCv: 'Mở trang CV',
  downloadCv: 'Tải CV (PDF)',
  currentWork: 'Công việc hiện tại, chi tiết hơn',
  dataProjects: 'Các dự án phân tích dữ liệu',
  skillsMore: 'Cũng có trong bộ công nghệ của tôi',
  githubProfile: 'Trang GitHub',
  newTab: 'mở trong thẻ mới',
  catIdle: 'Đang ngủ say trên bàn.',
  catHappy: 'Thích lắm. Nó dụi đầu vào bàn tay.',
  catHow: 'Bấm vào nó hoặc di chuột trên người nó để vuốt ve.',
  catHowTouch: 'Chạm vào nó hoặc dùng ngón tay vuốt ve.',
  catPet: 'Vuốt ve mèo',
  purrOn: 'Tiếng gừ gừ: bật',
  purrOff: 'Tiếng gừ gừ: tắt',
  certsIntro: 'Chọn một chứng chỉ để xem lớn.',
  certIssuer: 'Đơn vị cấp',
  certDate: 'Ngày cấp',
  certStatus: 'Trạng thái',
  certHours: 'Thời lượng',
  certId: 'Mã chứng chỉ',
  certCourses: 'Các khóa học',
  certVerify: 'Xác minh trực tuyến',
  certPdf: 'Mở PDF',
  certProgress: 'Chưa học xong nên chưa có chứng chỉ để xem.',
  certPrev: 'Chứng chỉ trước',
  certNext: 'Chứng chỉ sau',
  certOf: (i, n) => `${i} / ${n}`,
  pipelineSteps: 'Từng bước',
  pipelineProof: 'Trong CV của tôi',
  halves: { development: 'Lập trình và cloud', data: 'Dữ liệu và BI' },
  places: 'Trên tường',
  wallTitle: 'Công nghệ tôi dùng',
  wallIntro: 'Kỹ năng và hai pipeline dữ liệu thực tế.',
  wallClick: 'Bấm vào từng phần để xem gần.',
  wallTap: 'Chạm từng phần để xem gần.',
  placePrev: 'Trước',
  placeNext: 'Tiếp',
  placeOf: (i, n) => `${i} / ${n}`,
  placeSwipe: 'Vuốt ngang trên tường để xem phần tiếp theo.',
  languagesIntro: 'Những ngôn ngữ tôi dùng và mức độ thành thạo.',
  editorTitle: 'Hồ sơ của tôi trong trình soạn thảo',
  editorLoading: 'Đang mở trình soạn thảo…',
  editorFailed: 'Không tải được trình soạn thảo. Đây là hồ sơ của tôi.',
  editorDetails: 'Xem chi tiết',
  editorLess: 'Ẩn chi tiết',
  windowChoose: 'Chọn khung cảnh',
  windowFailed: 'Chưa tải được khung cảnh đó nên vẫn giữ khung cảnh cũ.',
  windowNote: 'Lựa chọn được lưu trên thiết bị này.',
  windowNoteVisit: 'Trình duyệt không cho trang lưu dữ liệu, nên lựa chọn chỉ giữ trong lần xem này.',
  fullProfile: 'Hồ sơ đầy đủ (bản 2D)',
  screenProjects: 'Bản demo',
  screenOpen: 'Mở ↗',
}

export const deskStrings = (lang: Lang): DeskStrings => (lang === 'vi' ? vi : en)
