import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { routes } from './router.tsx'

function renderAt(initialEntry: string) {
  const memoryRouter = createMemoryRouter(routes, {
    initialEntries: [initialEntry],
  })
  return render(<RouterProvider router={memoryRouter} />)
}

describe('AfyaCare foundation app', () => {
  it('renders overview with honest implementation status and defaults', () => {
    renderAt('/')

    expect(
      screen.getByRole('heading', { name: 'System Foundation' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/No live clinic data connected/)).toBeInTheDocument()
    expect(screen.getByText(/ETB/)).toBeInTheDocument()
    expect(screen.getAllByText(/Africa\/Addis_Ababa/).length).toBeGreaterThan(0)
  })

  it('navigates to Reception placeholder stating it is not yet implemented', async () => {
    const user = userEvent.setup()
    renderAt('/')

    const navLink = screen
      .getByRole('navigation', { name: 'Primary navigation' })
      .querySelector('a[href="/reception"]')
    expect(navLink).not.toBeNull()

    await user.click(navLink!)

    expect(
      screen.getByRole('heading', { name: 'Reception' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Reception is not implemented yet'),
    ).toBeInTheDocument()
  })

  it('renders a not-found state for unknown routes', () => {
    renderAt('/does-not-exist')

    expect(
      screen.getByRole('heading', { name: 'Page not found' }),
    ).toBeInTheDocument()
  })

  it('opens and closes the mobile navigation drawer', async () => {
    const user = userEvent.setup()
    renderAt('/')

    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }))
    expect(
      screen.getByRole('dialog', { name: 'Navigation menu' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close navigation menu' }))
    expect(
      screen.queryByRole('dialog', { name: 'Navigation menu' }),
    ).not.toBeInTheDocument()
  })
})
