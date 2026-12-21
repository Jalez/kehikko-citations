import { journey } from '../behaviour/journey.ts'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import { mailbox, resetServerStanding, unwrapKept } from 'kehikot-module-protocol/client'

import { App, KEPT } from '../src/app.tsx'

/**
 * The page, driven for real on both sides.
 *
 * The host is whatever posts `kehikot.hello` at the window — which is what a host is — and the
 * server's answers are a fake `fetch`, so a test can move the canvas between renders and stop the
 * server under an open page.
 */
const realFetch = globalThis.fetch
const settle = (ms = 30) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))))
const CONTEXT = { epic: null, theme: 'light', project: 'p', projectPath: '/p' }
let said: Record<string, unknown> = CONTEXT

/** Greet the page, as a host does on the frame's load. */
async function greet(context: Record<string, unknown> = {}, state: string | null = null) {
  said = { ...CONTEXT, ...context }
  window.postMessage({ type: 'kehikot.hello', protocol: 2, session: 's', state, context: said }, '*')
  await settle()
}

/** Move the canvas under an open page. */
async function move(context: Record<string, unknown>) {
  said = { ...said, ...context }
  window.postMessage({ type: 'kehikot.context', protocol: 2, ...said }, '*')
  await settle()
}

/** The page, framed and greeted. */
async function open(context: Record<string, unknown> = {}) {
  const drawn = render(<App />)
  await greet(context)
  return drawn
}

const cover = () => document.querySelector('[data-cover]')

/** The documents are the header's Document switch; with no host drawing it, the page's own "⋯" is the way to it. */
async function pickDocument(name: string) {
  if (!document.querySelector('[role="menu"]')) fireEvent.click(await screen.findByLabelText(/^Menu/))
  fireEvent.click(await screen.findByRole('menuitemradio', { name: new RegExp(`^✓?\\s*${name}$`) }))
}

beforeEach(() => {
  resetServerStanding()
  /* The mailbox replays what arrived before anybody listened, and the last test's greeting is not this one's. */
  mailbox.forget?.()
})

afterEach(() => {
  cleanup()
  globalThis.fetch = realFetch
  document.documentElement.className = ''
})

const citations = (epic: string) => ({
  epic,
  bib: 'refs.bib',
  files: ['main.tex'],
  rows: [{ key: `${epic}-key`, type: 'article', line: 1, times: 1, where: [], author: null, year: 2020, title: `Title of ${epic}`, venue: null }],
  broken: [],
  citesEverything: false,
  problems: [],
})

/** Serves two documents, `a` and `b`, and remembers what was asked for. */
function serve() {
  const asked: string[] = []
  globalThis.fetch = (async (url: string) => {
    const u = new URL(url, 'http://x')
    if (u.pathname.endsWith('/api/documents')) {
      return Response.json({
        documents: [
          { epic: 'a', title: null, entries: 1 },
          { epic: 'b', title: null, entries: 1 },
        ],
      })
    }
    const epic = u.searchParams.get('epic')!
    asked.push(`${epic}@${u.searchParams.get('project')}`)
    return Response.json({ citations: citations(epic) })
  }) as unknown as typeof fetch
  return asked
}

test('a hand pick holds only until the epic changes', async () => {
  const asked = serve()
  await open({ epic: 'a' })
  await screen.findByText('Title of a')

  await pickDocument('a')
  await move({ epic: 'b' })

  await screen.findByText('Title of b')
  expect(screen.queryByText('Title of a')).toBeNull()
  expect(asked.at(-1)).toBe('b@/p')
})

journey('UC-CITATIONS-4',
  ["Given I selected document B by hand", async () => {
    const asked = serve()
    await open({ epic: 'a', projectPath: '/p' })
    await screen.findByText('Title of a')
    await pickDocument('b')
    await screen.findByText('Title of b')

    return asked
  }],
  ["When I move to another project", async (asked) => {
    await move({ epic: 'a', projectPath: '/q' })

    return asked
  }],
  ["Then only its current document is requested", async (asked) => {
    await waitFor(() => expect(asked.at(-1)).toBe('a@/q'))
    expect(asked).not.toContain('b@/q')
  }],
)

test('with no epic and no pick the last document is not left drawn', async () => {
  serve()
  await open({ epic: 'a' })
  await screen.findByText('Title of a')

  await move({ epic: null })

  await waitFor(() => expect(cover()?.getAttribute('data-cover')).toBe('no-epic'))
  expect(document.body.textContent).toContain('No epic is open — open one in Kehikot.')
  /* Two documents are listed, so the cover says they can be picked. */
  expect(document.body.textContent).toContain('Or pick one of the documents in the Document menu')
  expect(screen.queryByText('Title of a')).toBeNull()
})

/** Document `a` again, with three entries: cited from the introduction, from the methods, and from nowhere. */
function serveThree() {
  const row = (key: string, ...files: string[]) => ({
    key, type: 'article', line: 1, times: files.length, author: null, year: key === "methods" ? 2024 : 2020, title: `Title of ${key}`, venue: null,
    where: files.map((file) => ({ file, line: 1, command: 'cite' })),
  })
  globalThis.fetch = (async (url: string) => {
    const u = new URL(url, 'http://x')
    if (u.pathname.endsWith('/api/documents')) {
      return Response.json({ documents: [{ epic: 'a', title: null, entries: 3 }, { epic: 'b', title: null, entries: 3 }] })
    }
    return Response.json({
      citations: {
        ...citations(u.searchParams.get('epic')!),
        rows: [row('intro', 'chapters/intro.tex'), row('methods', 'chapters/methods.tex'), row('nowhere')],
        broken: [{ key: 'typo', times: 1, where: [{ file: 'chapters/methods.tex', line: 9, command: 'cite' }] }],
      },
    })
  }) as unknown as typeof fetch
}

/** Anything on the page that talks about the ticked parts while there is an entry to show: there is to be none. */
const notice = () => screen.queryByTestId('focus') !== null || /outside the|picked part|host’s bar|stays until you close/.test(document.body.textContent ?? '')
const PARTS = (...picked: string[]) =>
  ['intro', 'methods'].map((id) => ({ id, heading: id, refs: [], picked: picked.includes(id), files: [`chapters/${id}.tex`] }))

journey('UC-CITATIONS-1',
  ["Given three entries and a broken key exist", async () => {
    serveThree()
  }],
  ["When I open the document without picking parts", async () => {
    await open({ epic: 'a', parts: PARTS() })
  }],
  ["Then I see all three entries and the broken key", async () => {
    await screen.findByText('Title of intro')
    expect(screen.getByText('Title of methods')).toBeTruthy()
    expect(screen.getByText('Title of nowhere')).toBeTruthy()
    expect(screen.getByText('typo')).toBeTruthy()
    expect(screen.getByText('3 of 3')).toBeTruthy()
    expect(screen.queryByTestId('focus')).toBeNull()
  }],
)

journey('UC-CITATIONS-2',
  ["Given the full bibliography is open", async () => {
    serveThree()
    await open({ epic: 'a', parts: PARTS() })
    await screen.findByText('Title of intro')

  }],
  ["When I pick the introduction", async () => {
    await move({ epic: 'a', parts: PARTS('intro') })

  }],
  ["Then only its cited entry remains", async () => {
    expect(screen.getByText('Title of intro')).toBeTruthy()
    expect(screen.queryByText('Title of methods')).toBeNull()
    expect(screen.queryByText('Title of nowhere')).toBeNull()
    expect(screen.queryByText('typo')).toBeNull()
    expect(screen.getByText('1 of 3')).toBeTruthy()
    expect(notice()).toBe(false)
  }],
)

journey('UC-CITATIONS-3',
  ["Given I am inspecting a methods entry", async () => {
    serveThree()
    await open({ epic: 'a', parts: PARTS() })
    fireEvent.click(await screen.findByText('Title of methods'))

  }],
  ["When I pick the introduction", async () => {
    await move({ epic: 'a', parts: PARTS('intro') })

  }],
  ["Then the entry stays until I close it", async () => {
    expect(screen.getByText('Title of methods')).toBeTruthy()
    /* It stays as it was, and nothing announces it. */
    expect(notice()).toBe(false)

    fireEvent.click(screen.getByText('Title of methods'))
    expect(screen.queryByText('Title of methods')).toBeNull()
  }],
)

test('parts that own none of the citing files leave one sentence in the empty place, not the filter’s and no second line', async () => {
  serveThree()
  await open({ epic: 'a', parts: [{ id: 'results', heading: 'Results', refs: [], picked: true, files: ['chapters/results.tex'] }] })
  expect((await screen.findByTestId('unfocused')).textContent).toBe('No entry is in the picked part.')
  expect(screen.queryByTestId('focus')).toBeNull()
  expect(document.body.textContent).not.toContain('host’s bar')
  expect(document.body.textContent).not.toContain('outside the')
  expect(screen.queryByText('The filter is hiding every entry')).toBeNull()
})

test('a host that sends a part’s documents narrows by the document’s own folder, and one that sends only files narrows the same', async () => {
  const row = (key: string, file: string) => ({
    key, type: 'article', line: 1, times: 1, author: null, year: 2020, title: `Title of ${key}`, venue: null,
    where: [{ file, line: 1, command: 'cite' }],
  })
  globalThis.fetch = (async (url: string) => {
    const u = new URL(url, 'http://x')
    if (u.pathname.endsWith('/api/documents')) return Response.json({ documents: [{ epic: 'a', title: null, entries: 2 }] })
    return Response.json({
      citations: { ...citations('a'), dir: '.kehikot/writing/a', rows: [row('intro', 'chapters/intro.tex'), row('methods', 'chapters/methods.tex')], broken: [] },
    })
  }) as unknown as typeof fetch
  const withDocuments = (picked: string) =>
    ['intro', 'methods'].map((id) => ({ id, heading: id, refs: [], picked: id === picked, documents: [`.kehikot/writing/a/chapters/${id}.tex`], files: [] }))

  await open({ epic: 'a', parts: withDocuments('intro') })
  expect(await screen.findByText('Title of intro')).toBeTruthy()
  expect(screen.queryByText('Title of methods')).toBeNull()
  expect(notice()).toBe(false)

  await move({ epic: 'a', parts: withDocuments('methods') })
  expect(screen.queryByText('Title of intro')).toBeNull()
  expect(screen.getByText('Title of methods')).toBeTruthy()
})

test('a document of another epic, picked by hand, is not narrowed by the open epic’s parts', async () => {
  serveThree()
  await open({ epic: 'a', parts: PARTS('intro') })
  await screen.findByText('Title of intro')
  expect(screen.queryByText('Title of nowhere')).toBeNull()

  await pickDocument('b')

  await screen.findByText('Title of methods')
  expect(screen.getByText('Title of nowhere')).toBeTruthy()
  expect(screen.queryByTestId('focus')).toBeNull()
})

describe('the not-ready moments, each as the one shared cover', () => {
  test('before anything has greeted the page it is waiting — never "no project" — and then unhosted', async () => {
    const asked = serve()
    render(<App />)
    await settle()
    expect(cover()?.getAttribute('data-cover')).toBe('waiting')
    expect(document.body.textContent).not.toContain('No project')
    /* Nothing is forced onto the document before a host has said a theme. */
    expect(document.documentElement.classList.contains('light')).toBe(false)
    await settle(800)
    expect(cover()?.getAttribute('data-cover')).toBe('unhosted')
    expect(document.body.textContent).toContain('Nothing is framing this page — open Bibliography in Kehikot.')
    /* And nothing was read: with no project there is nowhere to look. */
    expect(asked).toHaveLength(0)
  })

  journey('UC-CITATIONS-5',
    ["Given the host can show the bibliography", async () => {
      serve()
    }],
    ["When I open it without a project", async () => {
      await open({ projectPath: null, theme: 'dark' })
    }],
    ["Then the cover explains how to open a project", async () => {
      expect(cover()?.getAttribute('data-cover')).toBe('no-project')
      expect(document.body.textContent).toContain('No project is open — open one in Kehikot.')
      expect(document.body.textContent).toContain('out of the open project')
      expect(document.documentElement.classList.contains('dark')).toBe(true)
      expect(document.documentElement.classList.contains('light')).toBe(false)
    }],
  )

  test('a project and an epic: loading under the head, then the list', async () => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    globalThis.fetch = (async (url: string) => {
      const u = new URL(url, 'http://x')
      if (u.pathname.endsWith('/api/documents')) return Response.json({ documents: [] })
      await held
      return Response.json({ citations: citations('a') })
    }) as unknown as typeof fetch
    await open({ epic: 'a' })
    expect(cover()?.getAttribute('data-cover')).toBe('loading')
    expect(screen.getByRole('heading', { name: 'a' })).toBeTruthy()
    release()
    await screen.findByText('Title of a')
    expect(cover()).toBeNull()
  })

  journey('UC-CITATIONS-6',
    ["Given the server stops responding", async () => {
      serve()
      await open({ epic: 'a' })
      await screen.findByText('Title of a')

      const working = globalThis.fetch
      globalThis.fetch = (async () => {
        throw new TypeError('Load failed')
      }) as unknown as typeof fetch
      return working
    }],
    ["When I choose another document", async (working) => {
      await pickDocument('b')
      return working
    }],
    ["Then I can retry and see the new document", async (working) => {
      await waitFor(() => expect(cover()?.getAttribute('data-cover')).toBe('down'))
      expect(document.body.textContent).toContain('Bibliography’s own server is not answering.')
      expect(document.body.textContent).not.toContain('Load failed')
      /* The picker is still there: the cover is under the head, not over it. */
      expect(document.querySelector('[data-header-fallback]')).toBeTruthy()

      globalThis.fetch = working
      fireEvent.click(within(cover() as HTMLElement).getByRole('button', { name: 'Try again' }))
      await screen.findByText('Title of b')
      expect(cover()).toBeNull()
    }],
  )

  test('a refusal that is not "no such document" is said in the server’s own words', async () => {
    globalThis.fetch = (async (url: string) => {
      const u = new URL(url, 'http://x')
      if (u.pathname.endsWith('/api/documents')) return Response.json({ documents: [] })
      return Response.json({ ok: false, error: 'that is not an epic name' }, { status: 400 })
    }) as unknown as typeof fetch
    await open({ epic: 'a' })
    await screen.findByText('that is not an epic name')
    expect(document.body.textContent).not.toContain('No project')
  })

  test('the same sentence when the server answers "missing" under 200', async () => {
    globalThis.fetch = (async (url: string) => {
      const u = new URL(url, 'http://x')
      if (u.pathname.endsWith('/api/documents')) return Response.json({ documents: [] })
      return Response.json({ ok: false, missing: true, error: 'no document for "a" in this project' })
    }) as unknown as typeof fetch
    await open({ epic: 'a' })
    await screen.findByText('Nothing in this project holds a document for “a”')
  })

  test('no document for the epic stays this app’s own sentence', async () => {
    globalThis.fetch = (async (url: string) => {
      const u = new URL(url, 'http://x')
      if (u.pathname.endsWith('/api/documents')) return Response.json({ documents: [] })
      return Response.json({ ok: false, error: 'no document for "a" in this project' }, { status: 404 })
    }) as unknown as typeof fetch
    await open({ epic: 'a' })
    await screen.findByText('Nothing in this project holds a document for “a”')
  })
})

describe('the filter the host keeps', () => {
  journey('UC-CITATIONS-7',
    ["Given a host records changes", async () => {
      serve()
      const sent: { state: unknown; kehikko?: number }[] = []
      const hear = (event: MessageEvent) => {
        const data = event.data as { type?: string; method?: string; params?: { state?: string; kehikko?: number } }
        if (data?.type === 'kehikot.request' && data.method === 'state.set') sent.push({ state: KEPT.read(unwrapKept(data.params?.state ?? null).state), kehikko: data.params?.kehikko })
      }
      return { sent, hear }
    }],
    ["When the page registers its state listener", async ({ sent, hear }) => {
      window.addEventListener('message', hear)
      return { sent, hear }
    }],
    ["Then each greeting restores its settings without overwriting them", async ({ sent, hear }) => {
      try {
        const saved = { sifting: { query: 'zzz', standing: 'uncited' as const }, ordering: 'key' as const }
        render(<App />)
        await settle()
        /* Not greeted: nothing is written, least of all the defaults. */
        expect(sent).toHaveLength(0)
        await greet({ epic: 'a', kehikko: { id: 1, name: 'One' }, kept: KEPT.write(saved) })
        await settle(400)
        /* Arriving writes nothing of the page's own: the defaults are never written over what was kept. (The kept
           view, protocol 2.70.0, may write the view beside it; the page's own string goes through as it was.) */
        expect(sent.every((one) => JSON.stringify(one.state) === JSON.stringify(saved))).toBe(true)
        sent.length = 0
        const search = () => (screen.getByRole('searchbox') as HTMLInputElement).value
        expect(search()).toBe('zzz')

        /* A change is written for this kehikko, over everything else it kept. */
        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'yyy' } })
        expect(search()).toBe('yyy')
        await settle(400)
        expect(sent.at(-1)).toEqual({ state: { ...saved, sifting: { ...saved.sifting, query: 'yyy' } }, kehikko: 1 })

        /* Another kehikko shows its own filter, and one that kept nothing shows the defaults. */
        await move({ kehikko: { id: 2, name: 'Two' }, kept: KEPT.write({ sifting: { query: 'two', standing: 'all' }, ordering: 'key' }) })
        expect(search()).toBe('two')
        await move({ kehikko: { id: 3, name: 'Three' }, kept: null })
        expect(search()).toBe('')
      } finally {
        window.removeEventListener('message', hear)
      }
    }],
  )

  test('the kept string is read strictly', () => {
    expect(KEPT.read(null)).toBeNull()
    expect(KEPT.read('not json')).toBeNull()
    expect(KEPT.read('{"v":-1}')).toBeNull()
  })
})

test('hosted, the page declares its header, draws no pills and no select, and keeps the search and the count', async () => {
  serve()
  const sent: { type: string; items?: { id: string; kind: string }[] }[] = []
  const listen = (event: MessageEvent) => {
    if (event.data && typeof event.data === 'object' && 'type' in event.data) sent.push(event.data)
  }
  window.addEventListener('message', listen)
  await open({ epic: 'a' })
  await screen.findByText('Title of a')
  await settle(100)
  window.removeEventListener('message', listen)
  const last = sent.filter((one) => one.type === 'kehikot.header').at(-1)
  expect(last?.items?.map((one) => `${one.kind}:${one.id}`)).toEqual(['switch:document', 'switch:standing', 'switch:order'])
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(screen.queryByRole('button', { name: /^Cited|^Uncited|^Unc\./ })).toBeNull()
  expect(screen.getByLabelText('Filter the bibliography')).toBeTruthy()
  expect(document.body.textContent).toContain('1 of 1')
})

journey('UC-CITATIONS-8',
  ["Given the only entry is cited", async () => {
    serve()
    await open({ epic: 'a' })
    await screen.findByText('Title of a')
  }],
  ["When I choose Uncited", async () => {
    fireEvent.click(await screen.findByLabelText(/^Menu/))
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /^✓?\s*Uncited$/ }))
  }],
  ["Then the count falls to zero and I can clear the filter", async () => {
    /* The one entry has times: 1, so uncited leaves nothing, and the count says so beside the search. */
    await waitFor(() => expect(document.body.textContent).toContain('0 of 1'))
    expect(document.body.textContent).toContain('show everything')
  }],
)

describe('the footer the host draws', () => {
  type Sent = { type: string; items?: { id: string; kind: string; text?: string; value?: string }[]; id?: string; ok?: boolean }
  const sent: Sent[] = []
  const listen = (event: MessageEvent) => {
    if (event.data && typeof event.data === 'object' && 'type' in event.data) sent.push(event.data)
  }
  beforeEach(() => {
    sent.length = 0
    window.addEventListener('message', listen)
  })
  afterEach(() => window.removeEventListener('message', listen))
  const footer = () => sent.filter((one) => one.type === 'kehikot.footer').at(-1)?.items ?? null
  const item = (id: string) => footer()?.find((one) => one.id === id)
  /** Greet as a host that draws the header and the footer, with the kinds it says it draws. */
  async function footed(facts: Record<string, unknown>) {
    serve()
    render(<App />)
    said = { ...CONTEXT, epic: 'a' }
    window.postMessage({ type: 'kehikot.hello', protocol: 2, session: 's', state: null, context: said, header: true, ...facts }, '*')
    await screen.findByText('Title of a')
    await settle(60)
  }
  let n = 0
  const press = async (item: string, extra: Record<string, unknown> = {}) => {
    n += 1
    window.postMessage({ type: 'kehikot.press', protocol: 2, id: `foot-${n}`, item, place: 'footer', ...extra }, '*')
    await settle(60)
    return sent.find((one) => one.type === 'kehikot.pressed' && one.id === `foot-${n}`)
  }

  test('a host that draws a field is told the document, the search and its count, and the page draws none of them', async () => {
    await footed({ footer: true, footerKinds: ['text', 'meter', 'switch', 'toggle', 'go', 'run', 'input'] })
    expect(footer()?.map((one) => `${one.kind}:${one.id}`)).toEqual(['text:document', 'input:search', 'text:count'])
    expect(item('document')?.text).toBe('a · refs.bib')
    expect(item('count')?.text).toBe('1 of 1')
    expect(screen.queryByLabelText('Filter the bibliography')).toBeNull()
    expect(screen.queryByRole('heading')).toBeNull()
  })

  journey('UC-CITATIONS-9',
    ["Given the footer offers search", async () => {
      await footed({ footer: true, footerKinds: ['text', 'run', 'input'] })
    }],
    ["When I type a missing term", async () => {
      expect(await press('search', { text: 'zzz' })).toMatchObject({ ok: true })
    }],
    ["Then the count falls and Show everything restores the list", async () => {
      await waitFor(() => expect(item('count')?.text).toBe('0 of 1'))
      expect(item('search')?.value).toBe('zzz')
      expect(item('everything')?.kind).toBe('run')
      expect(await press('everything')).toMatchObject({ ok: true })
      await waitFor(() => expect(item('count')?.text).toBe('1 of 1'))
      expect(item('everything')).toBeUndefined()
    }],
  )

  test('a host that draws a footer but no field gets no search: the page keeps it, with the count beside it', async () => {
    await footed({ footer: true })
    expect(footer()?.map((one) => one.id)).toEqual(['document'])
    expect(screen.getByLabelText('Filter the bibliography')).toBeTruthy()
    expect(document.body.textContent).toContain('1 of 1')
  })

  test('a host that does not draw one is told nothing, and the page draws its lines as before', async () => {
    await footed({ footer: false })
    expect(footer()).toBeNull()
    expect(screen.getByRole('heading').textContent).toContain('a')
    expect(screen.getByLabelText('Filter the bibliography')).toBeTruthy()
  })
})

journey('UC-CITATIONS-11',
  ["Given the methods reference is newer than the introduction", async () => {
    serveThree()
    await open({ epic: 'a', parts: PARTS() })
    await screen.findByText('Title of intro')
  }],
  ["When I choose Newest", async () => {
    fireEvent.click(await screen.findByLabelText(/^Menu/))
    fireEvent.change(await screen.findByLabelText('Order'), { target: { value: 'year' } })
  }],
  ["Then methods comes first and all three entries remain", async () => {
    await waitFor(() => expect(screen.getAllByText(/^Title of /)[0]!.textContent).toBe('Title of methods'))
    expect(screen.getByText('3 of 3')).toBeTruthy()
  }],
)
