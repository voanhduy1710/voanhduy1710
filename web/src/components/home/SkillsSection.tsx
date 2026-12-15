import Image from 'next/image'
import { PageSection } from '@/components/PageSection'
import type { SiteContent } from '@/lib/content'
import { assetUrl } from '@/lib/content/assets'
import { groupTechStack, type TechGroupId } from '@/lib/techGroups'
import { HomeSection } from './HomeSection'

const GROUP_ORDER: TechGroupId[] = ['languages', 'frameworks', 'databases', 'infrastructure', 'data', 'more']

/** Skills: tech-stack logo grid, then the README's skills table (№ | Category | Tech & Tools). */
export function SkillsSection({
  labels,
  techStack,
  skills,
}: {
  labels: { title: string; techStack: string; groups: readonly string[]; skillsMatrix: string; no: string; category: string; tools: string }
  techStack: SiteContent['techStack']
  skills: SiteContent['skills']
}) {
  return (
    <HomeSection id="skills" title={labels.title}>
      <PageSection title={labels.techStack} heading="h3">
        <div className="flex flex-col gap-2">
          {groupTechStack(techStack).map((group) => (
            <div key={group.id} className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
              <h4 className="text-[0.65rem] font-semibold tracking-wide text-vsc-muted uppercase sm:w-[10.5rem] sm:shrink-0 sm:pt-[0.4rem]">{labels.groups[GROUP_ORDER.indexOf(group.id)]}</h4>
              <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                {group.items.map((tech) => (
                  <li
                    key={tech.logo}
                    className="flex items-center gap-2 rounded border border-vsc-border bg-vsc-sidebar/80 px-2 py-1 text-[0.8rem]"
                  >
              {/*
                The README's logos are large PNGs (up to 156 KB each, ~1 MB in all) shown about 34 px high. A plain
                eager <img> also made React preload every one of them in <head>, ahead of the page's JavaScript.
                next/image serves a resized WebP (48 / 96 px wide) and loads it lazily, near the Skills section.
              */}
              <Image
                src={assetUrl(tech.logo)}
                alt=""
                // Logos vary in aspect ratio and CSS sets the shown size, so the intrinsic size is set larger than any
                // rendered size (Next warns when only one dimension matches its attribute); `sizes` keeps the 48/96 px files.
                width={96}
                height={96}
                sizes="48px"
                loading="lazy"
                className="h-5 w-6 shrink-0 object-contain object-left"
              />
                    <span className="whitespace-nowrap">{tech.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </PageSection>

      <PageSection title={labels.skillsMatrix} heading="h3">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm leading-6 text-[#cccccc]">
            <thead>
              <tr className="border-b border-[#4a4a4a]">
                <th scope="col" className="w-10 py-2 pr-4 font-semibold text-vsc-heading">
                  {labels.no}
                </th>
                <th scope="col" className="py-2 pr-4 font-semibold text-vsc-heading">
                  {labels.category}
                </th>
                <th scope="col" className="py-2 font-semibold text-vsc-heading">
                  {labels.tools}
                </th>
              </tr>
            </thead>
            <tbody>
              {skills.map((row, i) => (
                <tr key={row.category} className="border-b border-vsc-border/70 align-top last:border-b-0">
                  <td className="py-2.5 pr-4 tabular-nums text-vsc-muted">{i + 1}</td>
                  <th scope="row" className="py-2.5 pr-4 font-semibold text-vsc-heading sm:whitespace-nowrap">
                    {row.category}
                  </th>
                  <td className="py-2.5">{row.tools.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </PageSection>
    </HomeSection>
  )
}
