import { hash, verify } from '@node-rs/argon2'

// Argon2id with the library defaults (OWASP-recommended). The salt is generated and stored inside the hash string.
export const hashPassword = (password: string) => hash(password)

export const verifyPassword = (passwordHash: string, password: string) => verify(passwordHash, password)
