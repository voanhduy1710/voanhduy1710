import { inlineText } from '@/lib/content/inline'
import type { Inline, Lang } from '@/lib/content/types'

/**
 * The two example pipelines under the skill lights. The steps use only tools and sources that the README names for this work;
 * `proof` is the README's own text about it, and a pipeline whose text is gone from the README is not shown.
 */
export const PIPELINE_IDS = ['retail', 'approvals'] as const
export type PipelineId = (typeof PIPELINE_IDS)[number]

export type PipelineStep = {
  /** Under the light. */
  label: string
  /** In the panel. */
  text: string
  /** A logo of the skills sheet, or the names of the sources on a card. */
  logo?: string
  names?: string[]
}
export type DeskPipeline = { id: PipelineId; title: string; intro: string; steps: PipelineStep[]; proof: Inline[][] }

const SOURCES = ['Nhanh.vn', 'Shopee', 'TikTok Shop', 'Facebook']

const TEXT: Record<Lang, Record<PipelineId, Omit<DeskPipeline, 'id' | 'proof'>>> = {
  en: {
    retail: {
      title: 'Retail sales data',
      intro: 'Sales data from every channel, brought together for daily reporting.',
      steps: [
        { label: 'Sources', names: SOURCES, text: 'The records come from Nhanh.vn ERP, Shopee, TikTok Shop and Facebook.' },
        { label: 'Dagster', logo: 'Dagster', text: 'Python jobs (Polars and Pandas) run on Dagster Cloud: they fetch, clean and match the records.' },
        { label: 'BigQuery', logo: 'Google BigQuery', text: 'Google BigQuery is the data warehouse.' },
        { label: 'Power BI', logo: 'Power BI', text: 'Power BI dashboards on star-schema models, refreshed every day.' },
      ],
    },
    approvals: {
      title: 'Payment approval checks',
      intro: 'Approval requests, checked as they come in.',
      steps: [
        { label: 'Lark Suite', logo: 'Lark Suite', text: 'An approval in Lark Suite sends a webhook in real time.' },
        { label: 'FastAPI', logo: 'FastAPI', text: 'A FastAPI backend receives and processes the event.' },
        { label: 'Supabase', logo: 'Supabase', text: 'The data is kept in Supabase.' },
        { label: 'React app', logo: 'React', text: 'The React web app shows the approval checks and the P&L dashboards, and points out disbursement discrepancies and duplicate payment requests.' },
      ],
    },
  },
  vi: {
    retail: {
      title: 'Dữ liệu bán lẻ',
      intro: 'Dữ liệu bán hàng từ mọi kênh, gom về một nơi để làm báo cáo mỗi ngày.',
      steps: [
        { label: 'Nguồn', names: SOURCES, text: 'Dữ liệu đến từ Nhanh.vn ERP, Shopee, TikTok Shop và Facebook.' },
        { label: 'Dagster', logo: 'Dagster', text: 'Các tác vụ Python (Polars và Pandas) chạy trên Dagster Cloud: lấy, làm sạch và đối soát dữ liệu.' },
        { label: 'BigQuery', logo: 'Google BigQuery', text: 'Google BigQuery là kho dữ liệu.' },
        { label: 'Power BI', logo: 'Power BI', text: 'Dashboard Power BI trên mô hình star schema, làm mới mỗi ngày.' },
      ],
    },
    approvals: {
      title: 'Đối soát phê duyệt chi',
      intro: 'Đề nghị phê duyệt được kiểm tra ngay khi gửi đến.',
      steps: [
        { label: 'Lark Suite', logo: 'Lark Suite', text: 'Mỗi phê duyệt trên Lark Suite gửi một webhook theo thời gian thực.' },
        { label: 'FastAPI', logo: 'FastAPI', text: 'Backend FastAPI nhận và xử lý sự kiện.' },
        { label: 'Supabase', logo: 'Supabase', text: 'Dữ liệu được lưu trong Supabase.' },
        { label: 'Ứng dụng React', logo: 'React', text: 'Ứng dụng web React hiển thị phần đối soát phê duyệt và dashboard P&L, chỉ ra chênh lệch chi tiền và đề nghị thanh toán bị trùng.' },
      ],
    },
  },
}

/** What a README bullet has to name to be the source of a pipeline. The first one has to be there. */
const PROOF: Record<PipelineId, string[][]> = {
  retail: [['Dagster', 'BigQuery', ...SOURCES], ['Power BI', 'dashboard']],
  approvals: [['React', 'FastAPI', 'Supabase', 'webhook']],
}

export function pipelinesFrom(lang: Lang, bullets: Inline[][]): DeskPipeline[] {
  const find = (words: string[]) => bullets.find((b) => words.every((w) => inlineText(b).toLowerCase().includes(w.toLowerCase())))
  return PIPELINE_IDS.flatMap((id) => {
    const proof = PROOF[id].map(find)
    return proof.every((p) => p !== undefined) ? [{ id, ...TEXT[lang][id], proof: proof as Inline[][] }] : []
  })
}
