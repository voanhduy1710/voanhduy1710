// @vitest-environment jsdom
import { act } from '@testing-library/react'
import { createElement as h } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it } from 'vitest'
import { IdeProvider } from '@/components/shell/IdeState'

afterEach(() => window.localStorage.clear())

it('hydration never repaints the stored IDE as VS Code', async () => {
  const tree = h(IdeProvider, null, h('p', null, 'page'))
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = renderToString(tree)
  window.localStorage.setItem('ide', 'pycharm')
  document.documentElement.dataset.ide = 'pycharm' // what the boot script did before paint
  const seen: (string | null)[] = []
  const observer = new MutationObserver((records) => records.forEach((r) => seen.push(r.oldValue)))
  observer.observe(document.documentElement, { attributeFilter: ['data-ide'], attributeOldValue: true })

  await act(async () => {
    hydrateRoot(container, tree)
  })
  await Promise.resolve()
  observer.disconnect()

  // Every value the attribute held: each record's old value, then the final one.
  expect([...seen, document.documentElement.dataset.ide].filter((v) => v !== 'pycharm')).toEqual([])
})
