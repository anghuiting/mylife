import { signInWithEmailAndPassword } from 'firebase/auth'
import { useState, type FormEvent } from 'react'
import { auth } from '../firebase'
import { btn, card, input, label } from '../ui'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await signInWithEmailAndPassword(auth, email, password)
    } catch (e) {
      const code = (e as { code?: string }).code
      setErr(code === 'auth/network-request-failed' ? '连不上网络，请稍后再试' : '邮箱或密码不对')
    }
    setBusy(false)
  }

  return (
    <form onSubmit={submit} className={card + ' mx-auto mt-[18dvh] max-w-sm space-y-3 p-8'}>
      <p className={label}>MAKE ROOM FOR LIFE</p>
      <h1 className="pb-3 font-title text-5xl">MyLife</h1>
      <input className={input} type="email" placeholder="邮箱" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input className={input} type="password" placeholder="密码" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      {err && <p className="text-sm text-red-700">{err}</p>}
      <button className={btn + ' w-full'} disabled={busy}>登录</button>
    </form>
  )
}
