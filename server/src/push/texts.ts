export type Lang = 'uk' | 'en'
export const lang = (l: string): Lang => (l === 'en' ? 'en' : 'uk')

// Notification texts live here, not in the client bundle: the server sends them while the app is closed
export const texts = {
  uk: {
    reminderTitle: 'Час почитати 📖',
    reminder: (title: string | null) => (title ? `«${title}» чекає на тебе` : 'Кілька сторінок перед сном?'),
    started: (name: string, title: string) => `${name} почав(-ла) «${title}» 📖`,
    finished: (name: string, title: string) => `${name} дочитав(-ла) «${title}» 🎉`,
    follow: (name: string) => `${name} тепер читає твої новини`,
    request: (name: string) => `${name} хоче підписатися на тебе`,
    accepted: (name: string) => `${name} прийняв(-ла) твій запит`,
    replied: (text: string) => `Відповідає тобі: ${text}`,
    chatRequest: (name: string) => `${name} хоче написати тобі`,
    sharedPost: (name: string) => `${name} ділиться з тобою дописом`,
    recommendTitle: 'Що почитати далі ✨',
    recommend: (title: string, author: string) => `«${title}»${author ? `, ${author}` : ''}: друзям сподобалось`,
  },
  en: {
    reminderTitle: 'Time to read 📖',
    reminder: (title: string | null) => (title ? `“${title}” is waiting for you` : 'A few pages before bed?'),
    started: (name: string, title: string) => `${name} started “${title}” 📖`,
    finished: (name: string, title: string) => `${name} finished “${title}” 🎉`,
    follow: (name: string) => `${name} now follows your reading`,
    request: (name: string) => `${name} wants to follow you`,
    accepted: (name: string) => `${name} accepted your request`,
    replied: (text: string) => `Replied to you: ${text}`,
    chatRequest: (name: string) => `${name} wants to message you`,
    sharedPost: (name: string) => `${name} shared a post with you`,
    recommendTitle: 'What to read next ✨',
    recommend: (title: string, author: string) => `“${title}”${author ? ` by ${author}` : ''}: your friends loved it`,
  },
} satisfies Record<Lang, unknown>
