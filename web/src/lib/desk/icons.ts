/**
 * The icon sheets of the desk (one picture each, so a screen or a panel needs one small download) and the contact marks
 * printed on the mug. The sheets are written by scripts/desk-icons.tsx from the site's own icons and the README's logos.
 */

/** Cells of `public/desk/editor-icons.webp`, left to right, top to bottom. Names are the shell's own icon names. */
export const EDITOR_ICONS = [
  'vscode', 'files', 'search', 'source', 'run', 'extensions', 'github', 'account',
  'settings', 'sidebar', 'panel', 'secondary', 'minimize', 'restore', 'close', 'chevron',
  'claude', 'chatgpt', 'changes', 'split', 'more', 'remote', 'branch', 'sync',
  'error', 'warning', 'golive', 'bell', 'download', 'folder-github', 'folder-public', 'folder-src',
  'folder-works', 'folder-bi', 'folder-certifications', 'person', 'star', 'experience', 'skills', 'projects',
  'contact', 'pdf', 'react', 'nestjs', 'typescript', 'fastapi', 'python', 'powerbi',
  'sql', 'appsscript', 'excel', 'file', 'markdown', 'git', 'vercel', 'nextjs',
  'npm', 'tsconfig', 'certificate',
] as const
export type EditorIcon = (typeof EDITOR_ICONS)[number]
export const EDITOR_SHEET = { src: '/desk/editor-icons.webp', cols: 8, cell: 64 } as const

/** Cells of `public/desk/skills.webp`: the emblem of each README tech-stack logo (names as in the README). */
export const SKILL_LOGOS = [
  'TypeScript', 'React', 'FastAPI', 'Supabase', 'Python', 'Google Apps Script',
  'Dagster', 'Selenium', 'Google Cloud Run', 'Docker', 'GitHub Actions', 'Railway',
  'Cloudflare', 'Google BigQuery', 'PostgreSQL', 'DuckDB', 'MySQL', 'Power BI',
  'Microsoft Azure', 'Render', 'Lark Suite',
] as const
export const SKILL_SHEET = { src: '/desk/skills.webp', cols: 6, rows: 4, cell: 96 } as const

/** Top left corner of cell `i` in a sheet. */
export const cellAt = (sheet: { cols: number; cell: number }, i: number) => ({ x: (i % sheet.cols) * sheet.cell, y: Math.floor(i / sheet.cols) * sheet.cell })

export type ChannelId = 'email' | 'phone' | 'github' | 'linkedin'

/**
 * Solid contact marks on a 24 x 24 grid (even-odd fill). GitHub: Octicons `mark-github` silhouette, as in
 * components/shell/icons.tsx (see THIRD_PARTY_NOTICES.md); the others are drawn for this site.
 */
export const CHANNEL_MARKS: Record<ChannelId, string> = {
  email: 'M3.6 4.5h16.8L12 11.6zM2 6.1l10 8.4 10-8.4V18a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 18z',
  phone: 'M6.7 2.2 9.6 2c.6 0 1.1.4 1.3 1l1.1 3.7c.1.5 0 1-.4 1.3L9.5 9.7c1 2 2.7 3.7 4.8 4.8l1.7-2.1c.3-.4.8-.5 1.3-.4l3.7 1.1c.6.2 1 .7 1 1.3l-.2 2.9c-.2 2.7-2.3 4.7-5 4.5C9 21.3 2.7 15 2.2 7.2 2 4.5 4 2.4 6.7 2.2z',
  github:
    'M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5z',
  linkedin: 'M4 2h16a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM5.3 9.7v9h2.9v-9zM6.75 5.2a1.7 1.7 0 1 0 .01 3.4 1.7 1.7 0 0 0-.01-3.4zM10 9.7v9h2.9v-4.7c0-1.3.5-2.1 1.6-2.1 1 0 1.5.8 1.5 2.1v4.7h2.9v-5.3c0-2.5-1.3-3.9-3.2-3.9-1.4 0-2.3.7-2.8 1.6V9.7z',
}
