import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Alert, Button, FormField, Input, Modal } from './index.ts'

describe('UI primitives', () => {
  it('Button disables clicks and sets aria-busy when loading', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(
      <Button loading onClick={onClick}>
        Save record
      </Button>,
    )

    const button = screen.getByRole('button', { name: 'Save record' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')

    await user.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('FormField connects label, aria-invalid, and error message', () => {
    render(
      <FormField label="Username" required error="Username is required.">
        {(props) => <Input {...props} />}
      </FormField>,
    )

    const input = screen.getByLabelText(/Username/)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const error = screen.getByRole('alert')
    expect(error).toHaveTextContent('Username is required.')
    expect(input).toHaveAttribute('aria-describedby', error.id)
  })

  it('Alert uses alert role for danger and status role for info', () => {
    const { rerender } = render(<Alert tone="info">Clinic defaults loaded.</Alert>)
    expect(screen.getByRole('status')).toHaveTextContent('Clinic defaults loaded.')

    rerender(<Alert tone="danger">Request failed.</Alert>)
    expect(screen.getByRole('alert')).toHaveTextContent('Request failed.')
  })

  it('Modal closes on Escape and restores focus to trigger', async () => {
    const user = userEvent.setup()

    function ModalHarness() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open dialog
          </button>
          <Modal
            open={open}
            title="Confirm action"
            description="Review before continuing."
            onClose={() => setOpen(false)}
          >
            <p>Modal content</p>
          </Modal>
        </>
      )
    }

    render(<ModalHarness />)
    const trigger = screen.getByRole('button', { name: 'Open dialog' })
    await user.click(trigger)

    expect(screen.getByRole('dialog', { name: 'Confirm action' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
