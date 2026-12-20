import { updateProfileSchema } from '@shared/schemas'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { endpoints, keys } from '../api/endpoints'
import { useAuth, useMe } from '../auth/AuthContext'
import { Avatar } from '../components/Avatar'
import { Button } from '../components/Button'
import { ImagePicker } from '../components/ImagePicker'
import { PageHeader } from '../components/PageHeader'
import { FormError, TextArea, TextField } from '../components/TextField'
import { t } from '../i18n/uk'
import { errorsFrom, validate, type FieldErrors } from '../lib/forms'

export function EditProfilePage() {
  const me = useMe()
  const { setUser } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [displayName, setDisplayName] = useState(me.displayName)
  const [bio, setBio] = useState(me.bio)
  const [avatarUrl, setAvatarUrl] = useState(me.avatarUrl)
  const [errors, setErrors] = useState<FieldErrors>({})

  const save = useMutation({
    mutationFn: endpoints.updateMe,
    onSuccess: async (updated) => {
      setUser(updated)
      await queryClient.invalidateQueries({ queryKey: keys.profile(me.username) })
      navigate('/profile', { replace: true })
    },
    onError: (err) => setErrors({ ...errorsFrom(err).fields, _: errorsFrom(err).message }),
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const result = validate(updateProfileSchema, { displayName, bio, avatarUrl })
    setErrors(result.errors ?? {})
    if (result.data) save.mutate(result.data)
  }

  return (
    <>
      <PageHeader title={t.profile.edit} back />
      <form onSubmit={submit} noValidate className="flex flex-col gap-5 px-5 pb-10">
        <ImagePicker bucket="avatars" label={t.profile.changeAvatar} onUploaded={setAvatarUrl}>
          <Avatar name={displayName || me.username} url={avatarUrl} size={104} />
        </ImagePicker>
        {avatarUrl && (
          <button type="button" onClick={() => setAvatarUrl(null)} className="-mt-3 min-h-11 text-sm font-semibold text-ink-muted">
            {t.profile.removeAvatar}
          </button>
        )}
        <TextField label={t.auth.displayName} value={displayName} onChange={(e) => setDisplayName(e.target.value)} error={errors.displayName} maxLength={50} />
        <TextArea label={t.profile.bio} placeholder={t.profile.bioPlaceholder} value={bio} onChange={(e) => setBio(e.target.value)} error={errors.bio} maxLength={300} />
        <FormError message={errors._ || errors.avatarUrl} />
        <Button type="submit" disabled={save.isPending}>{save.isPending ? t.common.saving : t.common.save}</Button>
      </form>
    </>
  )
}
