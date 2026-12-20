import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Avatar } from './Avatar'

describe('Avatar', () => {
  it('shows up to two initials when there is no photo', () => {
    render(<Avatar name="daria.nook_reader" />)
    expect(screen.getByText('DN')).toBeInTheDocument()
  })

  it('shows the photo when url is given', () => {
    const { container } = render(<Avatar name="Daria" url="https://example.com/a.webp" />)
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://example.com/a.webp')
  })
})
