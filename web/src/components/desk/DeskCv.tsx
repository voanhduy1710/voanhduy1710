'use client'

import { CvDocument } from '@/components/cv/CvDocument'
import { Inline } from '@/components/Inline'
import type { DeskData } from '@/lib/desk/data'
import type { DeskStrings } from '@/lib/desk/strings'
import '../../../public/cv/cv.css'
import './desk-cv.css'

/**
 * The whole CV on the desk: the sheet of the CV page itself (public/cv/CV_*.html and cv.css, nothing copied), as an A4
 * sheet where there is room for one and in a single readable column where there is not (desk-cv.css). Below it the README's
 * longer text about the current role. Loaded when the CV is opened, so its styles do not touch the rest of the home page.
 */
export default function DeskCv({ data, s }: { data: DeskData; s: DeskStrings }) {
  const job = data.jobs[0]
  // The analytics group: the README's project group after the full-stack one.
  const analytics = data.projects.find((p) => p.group !== data.projects[0]?.group)
  return (
    <>
      <div className="desk-cv">
        <CvDocument cv={data.cv} />
      </div>
      {job && (
        <>
          <h3>{s.currentWork}</h3>
          <p className="desk-muted">
            <strong>{job.company}</strong> · {job.role} · {job.period}
          </p>
          <ul className="desk-bullets">
            {job.bullets.map((b, i) => (
              <li key={i}>
                <Inline nodes={b} />
              </li>
            ))}
          </ul>
        </>
      )}
      {analytics && (
        <p>
          <a href={analytics.href}>{s.dataProjects} →</a>
        </p>
      )}
    </>
  )
}
