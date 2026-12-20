import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { AuthContext, type AuthState } from '../auth/AuthContext'
import { LoginPage } from './LoginPage'

function renderLogin(login: AuthState['login']) {
  const auth: AuthState = {
    user: null,
    status: 'signedOut',
    login,
    register: vi.fn(),
    logout: vi.fn(),
    clearLocalData: vi.fn(),
    setUser: vi.fn(),
  }
  render(
    <AuthContext value={auth}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<p>Головна сторінка</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext>,
  )
  return userEvent.setup()
}

describe('LoginPage', () => {
  it('shows field errors and does not call the API when the form is invalid', async () => {
    const login = vi.fn()
    const user = renderLogin(login)

    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.click(screen.getByRole('button', { name: 'Увійти' }))

    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Схоже, в email закралась помилка')).toBeInTheDocument()
    expect(screen.getByText('Введи пароль')).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()
  })

  it('sends normalized credentials and goes home on success', async () => {
    const login = vi.fn().mockResolvedValue(undefined)
    const user = renderLogin(login)

    await user.type(screen.getByLabelText('Email'), '  Daria@Example.com ')
    await user.type(screen.getByLabelText('Пароль'), 'cozy-reading-42')
    await user.click(screen.getByRole('button', { name: 'Увійти' }))

    expect(login).toHaveBeenCalledWith({ email: 'daria@example.com', password: 'cozy-reading-42' })
    expect(await screen.findByText('Головна сторінка')).toBeInTheDocument()
  })

  it('shows the server message when credentials are wrong', async () => {
    const login = vi.fn().mockRejectedValue(new ApiError(401, 'invalid_credentials', 'Невірний email або пароль'))
    const user = renderLogin(login)

    await user.type(screen.getByLabelText('Email'), 'daria@example.com')
    await user.type(screen.getByLabelText('Пароль'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Увійти' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Невірний email або пароль')
    expect(screen.getByRole('button', { name: 'Увійти' })).toBeEnabled()
  })
})
