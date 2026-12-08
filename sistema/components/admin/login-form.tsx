'use client'

import { Eye, EyeOff } from 'lucide-react'
import { useActionState, useState } from 'react'

import { login, type LoginState } from '@/app/admin/login/actions'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'

const initialState: LoginState = { error: null }

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(login, initialState)
  const [showPassword, setShowPassword] = useState(false)
  const hasError = Boolean(state.error)

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {/* Lets password managers save the shared team credential. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        defaultValue="equipe"
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />
      <FieldGroup>
        <Field data-invalid={hasError || undefined}>
          <FieldLabel htmlFor="password">Senha</FieldLabel>
          <InputGroup className="h-11">
            <InputGroupInput
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              autoFocus
              required
              aria-invalid={hasError || undefined}
              aria-describedby={hasError ? 'password-error' : undefined}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <FieldError id="password-error">{state.error}</FieldError>
        </Field>
      </FieldGroup>
      <Button type="submit" size="lg" className="h-11 w-full text-base" disabled={isPending}>
        {isPending && <Spinner aria-label="Entrando" data-icon="inline-start" />}
        Entrar
      </Button>
    </form>
  )
}
