import type { FeedItem, Page, Post, PostThread } from '@shared/types'
import type { InfiniteData, QueryClient } from '@tanstack/react-query'
import { keys } from '../api/endpoints'

type Cached = InfiniteData<Page<FeedItem | Post>> | PostThread

/** Changes one post everywhere it's shown: both feeds and its discussion. */
export function patchPost(queryClient: QueryClient, id: string, patch: (post: Post) => Partial<Post>) {
  const apply = <T extends FeedItem | Post>(item: T): T => (item.type === 'post' && item.id === id ? { ...item, ...patch(item) } : item)
  queryClient.setQueriesData<Cached>({ queryKey: keys.posts }, (data) => {
    if (!data) return data
    if ('pages' in data) return { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map(apply) })) }
    return { post: apply(data.post), replies: data.replies.map(apply) }
  })
}
