import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { setTransactionPin } from '../lib/bank'
import { updateProfile } from '../lib/profile'
import Logo from '../components/Logo'

const I = {
  user: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>,
  at: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94" /></svg>,
  mail: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 6-10 7L2 6" /></svg>,
  pin: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>,
  lock: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>,
  eye: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>,
  eyeOff: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>,
  shield: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>,
}

const COUNTRIES = [
  'Afghanistan', 'Albania', 'Algeria', 'American Samoa', 'Andorra', 'Angola', 'Anguilla', 'Antarctica', 'Antigua and Barbuda', 'Argentina', 'Armenia', 'Aruba', 'Australia', 'Austria', 'Azerbaijan',
  'Bahamas', 'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize', 'Benin', 'Bermuda', 'Bhutan', 'Bolivia', 'Bonaire, Sint Eustatius and Saba', 'Bosnia and Herzegovina', 'Botswana', 'Bouvet Island', 'Brazil', 'British Indian Ocean Territory', 'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi',
  'Cabo Verde', 'Cambodia', 'Cameroon', 'Canada', 'Cayman Islands', 'Central African Republic', 'Chad', 'Chile', 'China', 'Christmas Island', 'Cocos (Keeling) Islands', 'Colombia', 'Comoros', 'Congo', 'Cook Islands', 'Costa Rica', 'Croatia', 'Cuba', 'Curaçao', 'Cyprus', 'Czechia',
  'Democratic Republic of the Congo', 'Denmark', 'Djibouti', 'Dominica', 'Dominican Republic',
  'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia',
  'Falkland Islands', 'Faroe Islands', 'Fiji', 'Finland', 'France', 'French Guiana', 'French Polynesia', 'French Southern Territories',
  'Gabon', 'Gambia', 'Georgia', 'Germany', 'Ghana', 'Gibraltar', 'Greece', 'Greenland', 'Grenada', 'Guadeloupe', 'Guam', 'Guatemala', 'Guernsey', 'Guinea', 'Guinea-Bissau', 'Guyana',
  'Haiti', 'Heard Island and McDonald Islands', 'Honduras', 'Hong Kong', 'Hungary',
  'Iceland', 'India', 'Indonesia', 'Iran', 'Iraq', 'Ireland', 'Isle of Man', 'Israel', 'Italy', 'Ivory Coast',
  'Jamaica', 'Japan', 'Jersey', 'Jordan',
  'Kazakhstan', 'Kenya', 'Kiribati', 'Kosovo', 'Kuwait', 'Kyrgyzstan',
  'Laos', 'Latvia', 'Lebanon', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg',
  'Macao', 'Madagascar', 'Malawi', 'Malaysia', 'Maldives', 'Mali', 'Malta', 'Marshall Islands', 'Martinique', 'Mauritania', 'Mauritius', 'Mayotte', 'Mexico', 'Micronesia', 'Moldova', 'Monaco', 'Mongolia', 'Montenegro', 'Montserrat', 'Morocco', 'Mozambique', 'Myanmar',
  'Namibia', 'Nauru', 'Nepal', 'Netherlands', 'New Caledonia', 'New Zealand', 'Nicaragua', 'Niger', 'Nigeria', 'Niue', 'Norfolk Island', 'North Korea', 'North Macedonia', 'Northern Mariana Islands', 'Norway',
  'Oman',
  'Pakistan', 'Palau', 'Palestine', 'Panama', 'Papua New Guinea', 'Paraguay', 'Peru', 'Philippines', 'Pitcairn Islands', 'Poland', 'Portugal', 'Puerto Rico',
  'Qatar',
  'Réunion', 'Romania', 'Russia', 'Rwanda',
  'Saint Barthélemy', 'Saint Helena, Ascension and Tristan da Cunha', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Martin', 'Saint Pierre and Miquelon', 'Saint Vincent and the Grenadines', 'Samoa', 'San Marino', 'São Tomé and Príncipe', 'Saudi Arabia', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Singapore', 'Sint Maarten', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Georgia and the South Sandwich Islands', 'South Korea', 'South Sudan', 'Spain', 'Sri Lanka', 'Sudan', 'Suriname', 'Svalbard and Jan Mayen', 'Sweden', 'Switzerland', 'Syria',
  'Taiwan', 'Tajikistan', 'Tanzania', 'Thailand', 'Timor-Leste', 'Togo', 'Tokelau', 'Tonga', 'Trinidad and Tobago', 'Tunisia', 'Türkiye', 'Turkmenistan', 'Turks and Caicos Islands', 'Tuvalu',
  'Uganda', 'Ukraine', 'United Arab Emirates', 'United Kingdom', 'United States', 'United States Minor Outlying Islands', 'Uruguay', 'Uzbekistan',
  'Vanuatu', 'Vatican City', 'Venezuela', 'Vietnam', 'British Virgin Islands', 'U.S. Virgin Islands',
  'Wallis and Futuna', 'Western Sahara',
  'Yemen',
  'Zambia', 'Zimbabwe',
].sort((a, b) => a.localeCompare(b))
const CURRENCIES = ['USD ($)', 'EUR (€)', 'GBP (£)', 'NGN (₦)', 'CAD ($)', 'AUD ($)', 'INR (₹)', 'ZAR (R)']
const ACCOUNT_TYPES = ['Checking Account', 'Savings Account', 'Business Account', 'Student Account']

export default function Signup() {
  const { signUp } = useAuth()
  const navigate = useNavigate()

  const [f, setF] = useState({
    first: '', middle: '', last: '', username: '', email: '',
    dial: '+1', phone: '', country: '', currency: 'USD ($)', accountType: 'Checking Account', pin: '',
  })
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [showPw2, setShowPw2] = useState(false)
  const [agree, setAgree] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [verificationEmail, setVerificationEmail] = useState('')
  const [verificationCode, setVerificationCode] = useState('')

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  async function handleSubmit(e) {
    e.preventDefault()
    setError(''); setMessage('')
    if (!f.first.trim() || !f.last.trim()) { setError('First and last name are required.'); return }
    if (!f.username.trim()) { setError('Choose a username.'); return }
    if (!f.phone.trim()) { setError('Enter your phone number.'); return }
    if (!/^\+[1-9]\d{0,2}$/.test(f.dial)) { setError('Enter a valid country calling code, such as +1 or +234.'); return }
    if (!f.country) { setError('Select your country.'); return }
    if (!/^\d{4}$/.test(f.pin)) { setError('Your 4-digit PIN must be exactly 4 digits.'); return }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return }
    if (password !== confirm) { setError('Passwords do not match.'); return }
    if (!agree) { setError('Please agree to the Terms of Service and Privacy Policy.'); return }

    const full_name = [f.first, f.middle, f.last].map((x) => x.trim()).filter(Boolean).join(' ')
    setLoading(true)
    const { data, error } = await signUp(f.email, password, {
      full_name, first_name: f.first.trim(), middle_name: f.middle.trim(), last_name: f.last.trim(),
      username: f.username.trim(), currency: f.currency, account_type: f.accountType,
    })

    if (error) { setLoading(false); setError(error.message); return }

    if (data.session) {
      // Signed in immediately — persist profile details + PIN, then enter the app.
      try {
        await updateProfile({ phone: `${f.dial} ${f.phone}`.trim(), country: f.country, account_type: f.accountType })
        await setTransactionPin(f.pin)
      } catch { /* non-fatal; user can set these in settings */ }
      setLoading(false)
      navigate('/app', { replace: true })
    } else {
      setLoading(false)
      setVerificationEmail(f.email.trim())
      setMessage(`Enter the 6-digit confirmation code sent to ${f.email.trim()}.`)
    }
  }

  async function verifyEmail(e) {
    e.preventDefault()
    setError(''); setMessage('')
    if (!/^\d{6}$/.test(verificationCode)) { setError('Enter the 6-digit code from your email.'); return }
    setLoading(true)
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: verificationEmail,
      token: verificationCode,
      type: 'signup',
    })
    if (verifyError) {
      setLoading(false)
      setError(verifyError.message)
      return
    }
    try {
      await updateProfile({ phone: `${f.dial} ${f.phone}`.trim(), country: f.country, account_type: f.accountType })
      await setTransactionPin(f.pin)
    } catch (profileError) {
      setLoading(false)
      setError(`Email confirmed, but profile setup failed: ${profileError.message}`)
      return
    }
    setLoading(false)
    navigate('/app', { replace: true })
  }

  async function resendCode() {
    setError(''); setMessage('')
    setLoading(true)
    const { error: resendError } = await supabase.auth.resend({ type: 'signup', email: verificationEmail })
    setLoading(false)
    if (resendError) setError(resendError.message)
    else setMessage(`A new confirmation code was sent to ${verificationEmail}.`)
  }

  return (
    <div className="authx authx--signup">
      <div className="authx__logo"><Logo variant="light" /></div>

      <div className="authx__card authx__card--wide">
        <h1 className="authx__title">Create your account</h1>
        <p className="authx__subtitle">Join Lumina Bank in minutes</p>

        {!isSupabaseConfigured && (
          <div className="alert alert--warn">Supabase isn’t configured. Add your keys to <code>.env</code> and restart.</div>
        )}

        <form onSubmit={handleSubmit} hidden={Boolean(verificationEmail)}>
          <div className="authx__grid3">
            <div className="authx__field">
              <label className="authx__label">First Name <span className="authx__req">*</span></label>
              <div className="authx__inwrap">{I.user}<input value={f.first} onChange={set('first')} placeholder="John" /></div>
            </div>
            <div className="authx__field">
              <label className="authx__label">Middle Name</label>
              <input className="authx__control" value={f.middle} onChange={set('middle')} placeholder="M." />
            </div>
            <div className="authx__field">
              <label className="authx__label">Last Name <span className="authx__req">*</span></label>
              <input className="authx__control" value={f.last} onChange={set('last')} placeholder="Doe" />
            </div>
          </div>

          <div className="authx__field">
            <label className="authx__label">Username <span className="authx__req">*</span></label>
            <div className="authx__inwrap">{I.at}<input value={f.username} onChange={set('username')} placeholder="johndoe" autoComplete="username" /></div>
          </div>

          <div className="authx__field">
            <label className="authx__label">Email address <span className="authx__req">*</span></label>
            <div className="authx__inwrap">{I.mail}<input type="email" value={f.email} onChange={set('email')} placeholder="yourname@example.com" autoComplete="email" required /></div>
          </div>

          <div className="authx__field">
            <label className="authx__label">Phone number <span className="authx__req">*</span></label>
            <div className="authx__phone">
              <input className="authx__control" type="tel" inputMode="tel" aria-label="Country calling code" value={f.dial} onChange={set('dial')} placeholder="+1" maxLength={4} pattern="[+][1-9][0-9]{0,2}" title="Enter a country calling code, such as +1 or +234" />
              <input className="authx__control" type="tel" value={f.phone} onChange={set('phone')} placeholder="(201) 555-0123" />
            </div>
          </div>

          <div className="authx__grid2">
            <div className="authx__field">
              <label className="authx__label">Country <span className="authx__req">*</span></label>
              <select className="authx__control" value={f.country} onChange={set('country')}>
                <option value="">Select Country</option>
                {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="authx__field">
              <label className="authx__label">Currency <span className="authx__req">*</span></label>
              <select className="authx__control" value={f.currency} onChange={set('currency')}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div className="authx__grid2">
            <div className="authx__field">
              <label className="authx__label">Account Type <span className="authx__req">*</span></label>
              <select className="authx__control" value={f.accountType} onChange={set('accountType')}>
                {ACCOUNT_TYPES.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div className="authx__field">
              <label className="authx__label">4-Digit PIN <span className="authx__req">*</span></label>
              <div className="authx__inwrap">{I.pin}<input type="password" inputMode="numeric" maxLength={4} value={f.pin} onChange={(e) => setF((p) => ({ ...p, pin: e.target.value.replace(/\D/g, '') }))} placeholder="••••" /></div>
            </div>
          </div>

          <div className="authx__field">
            <label className="authx__label">Create password <span className="authx__req">*</span></label>
            <div className="authx__inwrap">
              {I.lock}
              <input type={showPw ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Create a strong password" autoComplete="new-password" minLength={6} />
              <button type="button" className="authx__eye" onClick={() => setShowPw((v) => !v)} aria-label="Toggle password">{showPw ? I.eyeOff : I.eye}</button>
            </div>
          </div>

          <div className="authx__field">
            <label className="authx__label">Confirm password <span className="authx__req">*</span></label>
            <div className="authx__inwrap">
              {I.lock}
              <input type={showPw2 ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Re-enter your password" autoComplete="new-password" />
              <button type="button" className="authx__eye" onClick={() => setShowPw2((v) => !v)} aria-label="Toggle password">{showPw2 ? I.eyeOff : I.eye}</button>
            </div>
          </div>

          <label className="authx__terms">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I agree to the <Link to="/security-and-privacy/terms-of-use">Terms of Service</Link> and <Link to="/security-and-privacy/privacy-policy">Privacy Policy</Link></span>
          </label>

          {error && <div className="alert alert--error">{error}</div>}
          {message && <div className="alert alert--success">{message}</div>}

          <button type="submit" className="btn btn--primary btn--block btn--lg authx__submit" disabled={loading}>
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        {verificationEmail && (
          <form onSubmit={verifyEmail}>
            <div className="authx__field">
              <label className="authx__label" htmlFor="signup-confirmation-code">Email confirmation code</label>
              <input id="signup-confirmation-code" className="authx__control" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={verificationCode} onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" required />
            </div>
            {error && <div className="alert alert--error">{error}</div>}
            {message && <div className="alert alert--success">{message}</div>}
            <button type="submit" className="btn btn--primary btn--block btn--lg authx__submit" disabled={loading}>
              {loading ? 'Verifying…' : 'Confirm email'}
            </button>
            <button type="button" className="btn btn--outline btn--block" onClick={resendCode} disabled={loading} style={{ marginTop: 10 }}>
              Send a new code
            </button>
          </form>
        )}

        <p className="authx__alt">Already have an account? <Link to="/login">Sign in</Link></p>
      </div>

      <p className="authx__foot">{I.shield} Your information is protected with bank-grade encryption</p>
    </div>
  )
}
