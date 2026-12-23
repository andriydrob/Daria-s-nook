import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Link } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { ApiError } from './api/client'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAuth } from './auth/RequireAuth'
import { AppLayout } from './components/AppLayout'
import { buttonClass } from './components/buttonStyles'
import { EmptyState } from './components/EmptyState'
import { t } from './i18n/uk'
import './index.css'
import { BookFormPage } from './pages/BookFormPage'
import { BookPage } from './pages/BookPage'
import { AppearancePage } from './pages/AppearancePage'
import { SettingsPage } from './pages/SettingsPage'
import { FollowRequestsPage } from './pages/FollowRequestsPage'
import { EditProfilePage } from './pages/EditProfilePage'
import { BlockedUsersPage } from './pages/BlockedUsersPage'
import { FeedPage, SavedPostsPage } from './pages/FeedPage'
import { FollowListPage } from './pages/FollowListPage'
import { LoginPage } from './pages/LoginPage'
import { ProfilePage } from './pages/ProfilePage'
import { ChatPage } from './pages/ChatPage'
import { MessagesPage } from './pages/MessagesPage'
import { PostPage } from './pages/PostPage'
import { ReadingPage } from './pages/ReadingPage'
import { RegisterPage } from './pages/RegisterPage'
import { SearchPage } from './pages/SearchPage'
import { ShelvesPage } from './pages/ShelvesPage'
import { StatsPage } from './pages/StatsPage'
import { UserPage } from './pages/UserPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Book data changes rarely; one minute of freshness avoids refetching on every tab switch
      staleTime: 60_000,
      // Retrying a 404 or 403 won't help; retry only network hiccups and server errors
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
})

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  {
    element: <AppLayout />,
    children: [
      // Public: shared links to a profile or a book work without an account
      { path: 'u/:username', element: <UserPage /> },
      { path: 'u/:username/followers', element: <FollowListPage direction="followers" /> },
      { path: 'u/:username/following', element: <FollowListPage direction="following" /> },
      { path: 'books/:id', element: <BookPage /> },
      {
        element: <RequireAuth />,
        children: [
          { index: true, element: <FeedPage /> },
          { path: 'search', element: <SearchPage /> },
          { path: 'shelves', element: <ShelvesPage /> },
          { path: 'stats', element: <StatsPage /> },
          { path: 'books/:id/read', element: <ReadingPage /> },
          { path: 'posts/:id', element: <PostPage /> },
          { path: 'saved', element: <SavedPostsPage /> },
          { path: 'messages', element: <MessagesPage /> },
          { path: 'messages/:username', element: <ChatPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'profile/edit', element: <EditProfilePage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'settings/appearance', element: <AppearancePage /> },
          { path: 'settings/requests', element: <FollowRequestsPage /> },
          { path: 'settings/blocked', element: <BlockedUsersPage /> },
          { path: 'books/new', element: <BookFormPage /> },
          { path: 'books/:id/edit', element: <BookFormPage /> },
        ],
      },
      {
        path: '*',
        element: <EmptyState title={t.notFound.title} action={<Link to="/" className={buttonClass()}>{t.notFound.action}</Link>} />,
      },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
