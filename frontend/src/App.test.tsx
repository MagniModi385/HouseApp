import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from './test/hooks'
import { mockApi, project, tokenResponse, user } from './test/mockApi'
import { renderApp, signIn } from './test/renderApp'

const noSession = {
  status: 401,
  body: { error_code: 'NOT_AUTHENTICATED', message: 'sign in' },
}

resetAfterEachTest()

describe('App shell', () => {
  it('shows the landing page to a signed-out visitor at /', async () => {
    mockApi({ 'POST /auth/refresh': () => noSession })
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: /before you spend a rupee/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/register')
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(screen.queryByRole('heading', { name: /hello/i })).toBeNull()
  })

  it('shows the dashboard, not the landing page, once signed in at /', async () => {
    mockApi({
      'POST /auth/refresh': () => ({ body: tokenResponse() }),
      'GET /projects': () => ({ body: [] }),
    })
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Hello, Alice' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Create an account' })).toBeNull()
  })

  it('shows the loading state, not the landing page, while the session is being restored', async () => {
    let answer: (response: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    )
    renderApp('/')
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Create an account' })).toBeNull()
    answer(new Response(JSON.stringify(noSession.body), { status: 401, headers: { 'Content-Type': 'application/json' } }))
    expect(await screen.findByRole('link', { name: 'Create an account' })).toBeInTheDocument()
  })

  it('still sends a signed-out visitor who asks for a project to the sign-in page', async () => {
    mockApi({ 'POST /auth/refresh': () => noSession })
    renderApp('/projects/p1')
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument()
  })

  it('renders the not-found page for unknown routes', () => {
    mockApi({ 'POST /auth/refresh': () => noSession })
    renderApp('/no-such-page')
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument()
  })

  it('restores an existing sign-in when the page opens', async () => {
    mockApi({
      'POST /auth/refresh': () => ({ body: tokenResponse() }),
      'GET /projects': () => ({ body: [project()] }),
    })
    renderApp('/')
    expect(await screen.findByRole('heading', { name: 'Hello, Alice' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Our house' })).toBeInTheDocument()
    expect(screen.getByText('Alice')).toBeInTheDocument()
  })

  it('signs in and shows the dashboard', async () => {
    const { calls } = mockApi({
      'POST /auth/refresh': () => noSession,
      'POST /auth/login': () => ({ body: tokenResponse() }),
      'GET /projects': () => ({ body: [] }),
    })
    renderApp('/login')

    fireEvent.change(await screen.findByLabelText('E-mail'), {
      target: { value: 'alice@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct horse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { name: 'Hello, Alice' })).toBeInTheDocument()
    const login = calls.find((c) => c.path === '/auth/login')
    expect(login?.body).toEqual({ email: 'alice@example.com', password: 'correct horse' })
  })

  it('explains a wrong password in plain language', async () => {
    mockApi({
      'POST /auth/refresh': () => noSession,
      'POST /auth/login': () => ({
        status: 401,
        body: { error_code: 'INVALID_CREDENTIALS', message: 'bad' },
      }),
    })
    renderApp('/login')

    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: 'a@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The e-mail or password is not correct.',
    )
  })

  it('creates an account', async () => {
    const { calls } = mockApi({
      'POST /auth/refresh': () => noSession,
      'POST /auth/register': () => ({ status: 201, body: tokenResponse() }),
      'GET /projects': () => ({ body: [] }),
    })
    renderApp('/register')

    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Alice' } })
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'alice@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct horse' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'correct horse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { name: 'Hello, Alice' })).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/auth/register')?.body).toEqual({
      email: 'alice@example.com',
      password: 'correct horse',
      name: 'Alice',
    })
  })

  it('does not create an account when the two passwords differ, and says so', async () => {
    const { calls } = mockApi({
      'POST /auth/refresh': () => noSession,
      'POST /auth/register': () => ({ status: 201, body: tokenResponse() }),
    })
    renderApp('/register')

    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Alice' } })
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'alice@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct horse' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'correct hoarse' } })
    expect(screen.getByText('The two passwords are not the same.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))

    expect(screen.getByText('The two passwords are not the same.')).toBeInTheDocument()
    expect(screen.getByLabelText('Confirm password')).toHaveAttribute('aria-invalid', 'true')
    expect(calls.some((c) => c.path === '/auth/register')).toBe(false)

    // fixing it takes the message away and lets the account be made
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'correct horse' } })
    expect(screen.queryByText('The two passwords are not the same.')).toBeNull()
  })

  it('signs out and returns to the sign-in page', async () => {
    signIn(user)
    mockApi({
      'GET /projects': () => ({ body: [] }),
      'POST /auth/logout': () => ({ status: 204 }),
    })
    renderApp('/')

    // Sign out lives in the account menu, under the person's name.
    fireEvent.click(await screen.findByRole('button', { name: 'Alice' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    // back on the landing page, with the way in one click away
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(screen.queryByRole('button', { name: 'Alice' })).toBeNull()
  })

  it('offers Settings in the account menu to administrators only', async () => {
    signIn({ ...user, is_admin: true })
    mockApi({ 'GET /projects': () => ({ body: [] }) })
    renderApp('/')

    fireEvent.click(await screen.findByRole('button', { name: 'Alice' }))
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument()
  })

  it('does not offer Settings to everyone else', async () => {
    signIn(user)
    mockApi({ 'GET /projects': () => ({ body: [] }) })
    renderApp('/')

    fireEvent.click(await screen.findByRole('button', { name: 'Alice' }))
    expect(screen.queryByRole('menuitem', { name: 'Settings' })).toBeNull()
  })

  it('has a skip link, landmarks and a title for the page', async () => {
    signIn(user)
    mockApi({ 'GET /projects': () => ({ body: [] }) })
    renderApp('/')

    expect(await screen.findByRole('link', { name: /skip to the main content/i })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(document.title).toBe('Your projects · Rennovate')
  })

  it('shows and hides the password on the sign-in page', async () => {
    mockApi({ 'POST /auth/refresh': () => noSession })
    renderApp('/login')

    const password = await screen.findByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  })
})
