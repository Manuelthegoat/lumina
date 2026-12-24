import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { isAdmin, listAdminUsers, setUserAdminRole } from '../lib/admin'

const bannerStyle = { background: 'linear-gradient(120deg, #1a2744 0%, #0b1324 100%)' }

export default function AdminUsers() {
  const [allowed, setAllowed] = useState(null)
  const [users, setUsers] = useState([])
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      let ok
      try {
        ok = await isAdmin()
        if (!active) return
        setAllowed(ok)
      } catch (e) {
        if (active) {
          setError(`Could not verify admin access: ${e.message}`)
          setAllowed('error')
        }
        return
      }
      if (!ok) return
      try {
        const rows = await listAdminUsers()
        if (active) setUsers(rows)
      } catch (e) {
        if (active) setError(`Could not load users: ${e.message}`)
      }
    }
    load()
    return () => { active = false }
  }, [])

  const visibleUsers = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return users
    return users.filter((user) =>
      `${user.full_name || ''} ${user.email || ''}`.toLowerCase().includes(needle),
    )
  }, [users, query])

  async function changeRole(user) {
    const nextRole = !user.is_admin
    setBusyId(user.id)
    setError('')
    setNotice('')
    try {
      await setUserAdminRole(user.id, nextRole)
      setUsers((current) => current.map((item) =>
        item.id === user.id ? { ...item, is_admin: nextRole } : item,
      ))
      setNotice(`${user.full_name || user.email || 'User'} is ${nextRole ? 'now' : 'no longer'} an admin.`)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusyId('')
    }
  }

  if (allowed === false) return <Navigate to="/app" replace />
  if (allowed === 'error') return <div className="panel"><div className="alert alert--error" role="alert">{error}</div></div>
  if (allowed === null) return <div className="panel"><p className="muted">Checking administrator access…</p></div>

  return (
    <div className="dc">
      <div className="appbanner" style={bannerStyle}>
        <div className="appbanner__title">
          <span className="appbanner__icon" aria-hidden="true">◆</span>
          <div>
            <h1>User Administration</h1>
            <p>Manage administrator access for signed-up users</p>
          </div>
        </div>
      </div>

      <section className="panel" aria-label="User administration">
        <div className="dc__field" style={{ maxWidth: 480 }}>
          <label htmlFor="admin-user-search">Find a user</label>
          <input
            id="admin-user-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name or email"
          />
        </div>
        {error && <div className="alert alert--error" role="alert">{error}</div>}
        {notice && <div className="alert alert--success" role="status">{notice}</div>}

        {visibleUsers.length === 0 ? (
          <p className="muted">No matching users.</p>
        ) : (
          <div className="txtable-wrap">
            <table className="txtable">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th><th>Action</th></tr>
              </thead>
              <tbody>
                {visibleUsers.map((user) => (
                  <tr key={user.id}>
                    <td data-label="Name">{user.full_name || '—'}</td>
                    <td data-label="Email">{user.email || '—'}</td>
                    <td data-label="Role">{user.is_admin ? 'Admin' : 'Customer'}</td>
                    <td data-label="Action">
                      <button
                        type="button"
                        className={`btn ${user.is_admin ? 'btn--outline' : 'btn--primary'} admin__btn`}
                        disabled={busyId === user.id}
                        onClick={() => changeRole(user)}
                      >
                        {busyId === user.id ? 'Saving…' : user.is_admin ? 'Remove admin' : 'Make admin'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
