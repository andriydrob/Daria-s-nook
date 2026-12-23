import type { Post } from '@shared/types'
import { QueryClient } from '@tanstack/react-query'
import { expect, it } from 'vitest'
import { keys } from '../api/endpoints'
import { patchPost } from './posts'

const post = (id: string) => ({ type: 'post', id, likesCount: 0 }) as Post

it('updates a post in the feeds and in its discussion, and nothing else', () => {
  const client = new QueryClient()
  client.setQueryData(keys.feed, { pages: [{ items: [{ type: 'rated', id: 'a' }, post('a'), post('b')], nextCursor: null }], pageParams: [undefined] })
  client.setQueryData(keys.post('b'), { post: post('b'), replies: [post('a')] })
  patchPost(client, 'a', (p) => ({ likesCount: p.likesCount + 1 }))
  expect(client.getQueryData(keys.feed)).toMatchObject({ pages: [{ items: [{ type: 'rated', id: 'a' }, { likesCount: 1 }, { likesCount: 0 }] }] })
  expect(client.getQueryData(keys.post('b'))).toMatchObject({ post: { likesCount: 0 }, replies: [{ likesCount: 1 }] })
})
