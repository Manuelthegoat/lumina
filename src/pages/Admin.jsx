import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { formatCurrency, maskAccount, formatDate } from "../lib/format";
import {
  isAdmin,
  listAdminUsers,
  setUserRestricted,
  listAdminTransactions,
  updateAdminTransaction,
  getTransactionReviewThreshold,
  setTransactionReviewThreshold,
  decideAdminTransaction,
  reverseAdminTransaction,
  listCardApps,
  listLoanApps,
  listGrantApps,
  setCardAppStatus,
  setLoanStatus,
  setGrantStatus,
  listPaymentMethods,
  savePaymentMethod,
  uploadPaymentQr,
  listAdminFundingAccounts,
  adminFundAccount,
} from "../lib/admin";
import { listAdminTickets, addAdminReply, setTicketStatus } from "../lib/tickets";

const shield = (
  <svg
    width="26"
    height="26"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);
const lock = (
  <svg
    width="26"
    height="26"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

const adminBanner = {
  background: "linear-gradient(120deg, #1a2744 0%, #0b1324 100%)",
};

function toLocalDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function PasswordGate({ onUnlock }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  function submit(e) {
    e.preventDefault();
    if (
      pw === (import.meta.env.VITE_TEST_FUNDING_PASSWORD || "changeme-test")
    ) {
      sessionStorage.setItem("admin_unlocked", "1");
      onUnlock();
    } else setErr("Incorrect password.");
  }
  return (
    <div className="dc">
      <div className="appbanner" style={adminBanner}>
        <div className="appbanner__title">
          <span className="appbanner__icon">{lock}</span>
          <div>
            <h1>Admin Console</h1>
            <p>Enter the admin password to continue.</p>
          </div>
        </div>
      </div>
      <div className="panel" style={{ maxWidth: 440 }}>
        <form onSubmit={submit} className="loan__form">
          <div className="dc__field">
            <label>Password</label>
            <input
              type="password"
              value={pw}
              onChange={(e) => {
                setPw(e.target.value);
                setErr("");
              }}
              placeholder="••••••••"
              autoFocus
            />
          </div>
          {err && <div className="alert alert--error">{err}</div>}
          <button type="submit" className="btn btn--primary btn--block btn--lg">
            Unlock
          </button>
        </form>
      </div>
    </div>
  );
}

function TestFundingPanel() {
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function reload() {
    const a = await listAdminFundingAccounts();
    setAccounts(a);
    setAccountId(
      (prev) => a.some((x) => x.id === prev) ? prev : (a.find((x) => x.type === "checking")?.id || a[0]?.id || ""),
    );
  }
  useEffect(() => {
    reload().catch((e) => setError(e.message));
  }, []);
  async function submit(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter a valid amount.");
      return;
    }
    setBusy(true);
    try {
      const selected = accounts.find((a) => a.id === accountId);
      if (!selected) throw new Error("Choose an account to fund.");
      await adminFundAccount({
        accountId,
        amount: value,
        description: "Deposit",
      });
      setNotice(`A ${formatCurrency(value)} deposit was recorded for ${selected.full_name || selected.email || "the selected user"}'s ${selected.name} account. Transactions above the review threshold remain pending until approved.`);
      setAmount("");
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="panel admin-funding-panel" style={{ maxWidth: 560 }}>
      {notice && <div className="alert alert--success">{notice}</div>}
      <form onSubmit={submit} className="loan__form">
        <div className="dc__field">
          <label htmlFor="fund-user-account">User account</label>
          <select
            id="fund-user-account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            required
          >
            <option value="">Choose a user account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name || a.email || "User"} ({a.email || "no email"}) - {a.name} ({maskAccount(a.account_number)}) -{" "}
                {formatCurrency(a.balance)}
              </option>
            ))}
          </select>
        </div>
        <div className="dc__field">
          <label>Amount to Credit</label>
          <div className="dc__amount">
            <span>$</span>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required
            />
          </div>
        </div>
        {error && <div className="alert alert--error">{error}</div>}
        <button
          type="submit"
          className="btn btn--primary btn--block btn--lg"
          disabled={busy}
        >
          {busy ? "Crediting…" : "Credit Account"}
        </button>
      </form>
    </div>
  );
}

function WireAccountPanel() {
  const methods = ["Pay with Wire", "USDT", "Ethereum", "Bitcoin"];
  const [method, setMethod] = useState(methods[0]);
  const [records, setRecords] = useState({});
  const [address, setAddress] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    listPaymentMethods().then((rows) => {
      const next = Object.fromEntries(rows.map((row) => [row.method, row]));
      setRecords(next); setAddress(next[method]?.address || "");
    }).catch((e) => setError(e.message));
  }, []);
  function changeMethod(value) { setMethod(value); setAddress(records[value]?.address || ""); setFile(null); setError(""); setNotice(""); }
  async function save(e) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    let uploadedPath = "";
    try {
      const oldPath = records[method]?.qr_path || "";
      uploadedPath = file ? await uploadPaymentQr(method, file) : oldPath;
      await savePaymentMethod({ method, address, qrPath: uploadedPath });
      const rows = await listPaymentMethods();
      const next = Object.fromEntries(rows.map((row) => [row.method, row]));
      setRecords(next); setFile(null);
      if (file && oldPath && oldPath !== uploadedPath) {
        // Older QR images are harmless if cleanup fails.
      }
      setNotice("Payment details saved.");
    }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="panel" style={{ maxWidth: 560 }}>
    <form onSubmit={save} className="loan__form">
      <div className="dc__field"><label htmlFor="payment-method">Payment method</label>
        <select id="payment-method" value={method} onChange={(e) => changeMethod(e.target.value)}>{methods.map((name) => <option key={name}>{name}</option>)}</select></div>
      <div className="dc__field"><label htmlFor="payment-address">{method === "Pay with Wire" ? "Account number shown to customers" : "Wallet address shown to customers"}</label>
        <input id="payment-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={256} required /></div>
      <div className="dc__field"><label htmlFor="payment-qr">QR code image (optional; PNG, JPG, or WebP, up to 5 MB)</label>
        <input id="payment-qr" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        {file && <small>{file.name}</small>}
        {!file && records[method]?.qr_url && <img className="payment-qr" src={records[method].qr_url} alt={`${method} QR code currently shown to customers`} />}</div>
      {error && <div className="alert alert--error">{error}</div>}
      {notice && <div className="alert alert--success">{notice}</div>}
      <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={busy}>{busy ? "Saving…" : "Save Payment Details"}</button>
    </form>
  </div>;
}

function Badge({ status }) {
  const s = (status || "").toLowerCase();
  const cls =
    s === "approved" || s === "active" || s === "paid"
      ? "is-ok"
      : s === "declined" || s === "restricted"
        ? "is-no"
        : "is-pending";
  return <span className={`admin__badge ${cls}`}>{status}</span>;
}

export default function Admin() {
  const [allowed, setAllowed] = useState(null); // null = checking
  const [tab, setTab] = useState("cards");
  const [cards, setCards] = useState([]);
  const [loans, setLoans] = useState([]);
  const [grants, setGrants] = useState([]);
  const [users, setUsers] = useState([]);
  const [userQuery, setUserQuery] = useState("");
  const [transactions, setTransactions] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [activeSupportTicketId, setActiveSupportTicketId] = useState("");
  const [supportReply, setSupportReply] = useState("");
  const [transactionQuery, setTransactionQuery] = useState("");
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [reviewThreshold, setReviewThreshold] = useState("10000");
  const [thresholdBusy, setThresholdBusy] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  async function reloadReviews() {
    const [c, l, g] = await Promise.all([
      listCardApps(),
      listLoanApps(),
      listGrantApps(),
    ]);
    setCards(c);
    setLoans(l);
    setGrants(g);
  }

  async function reloadSupportTickets() {
    const rows = await listAdminTickets();
    setSupportTickets(rows);
    return rows;
  }

  async function openSupportTab() {
    setTab("support");
    setError("");
    try {
      await reloadSupportTickets();
    } catch (err) {
      setError(err.message);
    }
  }

  async function replyToSupportTicket(event) {
    event.preventDefault();
    const ticket = supportTickets.find((row) => row.id === activeSupportTicketId);
    if (!ticket || !supportReply.trim()) return;
    setError("");
    setBusyId(ticket.id);
    try {
      await addAdminReply(ticket.id, supportReply);
      setSupportReply("");
      await reloadSupportTickets();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  async function toggleSupportTicketStatus(ticket) {
    setError("");
    setBusyId(ticket.id);
    try {
      await setTicketStatus(ticket.id, ticket.status === "Open" ? "Closed" : "Open");
      await reloadSupportTickets();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  useEffect(() => {
    isAdmin()
      .then((ok) => {
        setAllowed(ok);
        if (ok) return Promise.all([reloadReviews(), listAdminUsers(), listAdminTransactions(), getTransactionReviewThreshold()]).then(([, userRows, transactionRows, threshold]) => {
          setUsers(userRows);
          setTransactions(transactionRows);
          setReviewThreshold(String(threshold));
        });
      })
      .catch((e) => {
        setAllowed(false);
        setError(e.message);
      });
  }, []);

  async function act(kind, id, status) {
    setError("");
    setBusyId(id);
    try {
      if (kind === "card") await setCardAppStatus(id, status);
      else if (kind === "loan") await setLoanStatus(id, status);
      else await setGrantStatus(id, status);
      await reloadReviews();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  async function toggleRestriction(user) {
    const restricted = !user.is_restricted;
    setError("");
    setBusyId(user.id);
    try {
      await setUserRestricted(user.id, restricted);
      setUsers((current) => current.map((row) => row.id === user.id ? { ...row, is_restricted: restricted } : row));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  function editTransaction(row) {
    setEditingTransaction({
      id: row.id,
      type: row.type,
      amount: String(row.amount),
      description: row.description || "",
      created_at: toLocalDateTime(row.created_at),
    });
    setError("");
  }

  async function saveTransaction(event) {
    event.preventDefault();
    if (!editingTransaction) return;
    setError("");
    setBusyId(editingTransaction.id);
    try {
      await updateAdminTransaction({
        ...editingTransaction,
        amount: Number(editingTransaction.amount),
        created_at: new Date(editingTransaction.created_at).toISOString(),
      });
      setTransactions(await listAdminTransactions());
      setEditingTransaction(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  async function saveReviewThreshold(event) {
    event.preventDefault();
    setError("");
    setThresholdBusy(true);
    try {
      await setTransactionReviewThreshold(reviewThreshold);
      setReviewThreshold(String(Number(reviewThreshold)));
    } catch (err) {
      setError(err.message);
    } finally {
      setThresholdBusy(false);
    }
  }

  async function handleTransactionDecision(row, decision) {
    setError("");
    setBusyId(row.id);
    try {
      await decideAdminTransaction(row.id, decision);
      setTransactions(await listAdminTransactions());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  async function handleTransactionReverse(row) {
    if (!window.confirm(`Reverse this ${row.type} of ${formatCurrency(row.amount)} for ${row.user_name || row.user_email || "this user"}?`)) return;
    setError("");
    setBusyId(row.id);
    try {
      await reverseAdminTransaction(row.id);
      setTransactions(await listAdminTransactions());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  async function reloadTransactions() {
    setError("");
    try {
      setTransactions(await listAdminTransactions());
    } catch (err) {
      setError(err.message);
    }
  }

  if (allowed === false) return <Navigate to="/app" replace />;

  if (allowed === null) {
    return <div className="panel"><p className="muted">Checking administrator access…</p></div>;
  }

  const pendingCards = cards.filter((c) => c.status === "Pending").length;
  const pendingLoans = loans.filter((l) => l.status === "Pending").length;
  const pendingGrants = grants.filter((g) => g.status === "Pending").length;
  const pendingTransactions = transactions.filter((t) => t.status === "pending_review").length;
  const visibleUsers = users.filter((user) => !user.is_admin && `${user.full_name || ""} ${user.email || ""}`.toLowerCase().includes(userQuery.trim().toLowerCase()));

  function Actions({ kind, row, approveStatus }) {
    if (row.status !== "Pending")
      return <span className="muted">Reviewed</span>;
    return (
      <span className="admin__actions">
        <button
          className="btn btn--primary admin__btn"
          disabled={busyId === row.id}
          onClick={() => act(kind, row.id, approveStatus)}
        >
          Approve
        </button>
        <button
          className="btn btn--outline admin__btn admin__btn--no"
          disabled={busyId === row.id}
          onClick={() => act(kind, row.id, "Declined")}
        >
          Decline
        </button>
      </span>
    );
  }

  return (
    <div className="dc">
      <div className="appbanner" style={adminBanner}>
        <div className="appbanner__title">
          <span className="appbanner__icon">{shield}</span>
          <div>
            <h1>Admin Console</h1>
            <p>Review and approve applications across all users</p>
          </div>
        </div>
      </div>

      {allowed === null && (
        <div className="panel">
          <p className="muted">Checking admin access…</p>
        </div>
      )}

      {allowed === false && (
        <div className="panel">
          <div className="alert alert--error">
            {error || "Admin access required."}
          </div>
          <p className="muted" style={{ marginTop: 10 }}>
            Your account is not marked as an admin. Set{" "}
            <code>profiles.is_admin = true</code> for your user in Supabase.
          </p>
        </div>
      )}

      {allowed === true && (
        <>
          <div className="admin__tabs">
            <button
              className={`btn--chip${tab === "cards" ? " is-active" : ""}`}
              onClick={() => setTab("cards")}
            >
              Card Applications{pendingCards ? ` (${pendingCards})` : ""}
            </button>
            <button
              className={`btn--chip${tab === "loans" ? " is-active" : ""}`}
              onClick={() => setTab("loans")}
            >
              Loans{pendingLoans ? ` (${pendingLoans})` : ""}
            </button>
            <button
              className={`btn--chip${tab === "grants" ? " is-active" : ""}`}
              onClick={() => setTab("grants")}
            >
              Grants{pendingGrants ? ` (${pendingGrants})` : ""}
            </button>
            <button
              className={`btn--chip${tab === "test" ? " is-active" : ""}`}
              onClick={() => setTab("test")}
            >
              Funding
            </button>
            <button className={`btn--chip${tab === "wire" ? " is-active" : ""}`} onClick={() => setTab("wire")}>Payment Methods</button>
            <button className={`btn--chip${tab === "users" ? " is-active" : ""}`} onClick={() => { setTab("users"); setError(""); setUserQuery(""); }}>Users</button>
            <button className={`btn--chip${tab === "transactions" ? " is-active" : ""}`} onClick={() => { setTab("transactions"); setError(""); setTransactionQuery(""); setEditingTransaction(null); reloadTransactions(); }}>Transactions{pendingTransactions ? ` (${pendingTransactions} under review)` : ""}</button>
            <button className={`btn--chip${tab === "support" ? " is-active" : ""}`} onClick={openSupportTab}>Support Tickets{supportTickets.filter((ticket) => ticket.status === "Open").length ? ` (${supportTickets.filter((ticket) => ticket.status === "Open").length})` : ""}</button>
          </div>

          {error && <div className="alert alert--error">{error}</div>}

          {tab === "cards" && (
            <div className="panel">
              {cards.length === 0 ? (
                <p className="muted">No card applications.</p>
              ) : (
                <div className="txtable-wrap">
                  <table className="txtable">
                    <thead>
                      <tr>
                        <th>Applicant</th>
                        <th>Tier / Brand</th>
                        <th>Fee</th>
                        <th>Location</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cards.map((c) => (
                        <tr key={c.id}>
                          <td data-label="Applicant">
                            {c.cardholder || c.applicant}
                          </td>
                          <td data-label="Tier / Brand">
                            {c.tier} · {c.brand}
                          </td>
                          <td data-label="Fee">{formatCurrency(c.fee)}</td>
                          <td data-label="Location">
                            {[c.city, c.country].filter(Boolean).join(", ") ||
                              "—"}
                          </td>
                          <td data-label="Date">{formatDate(c.created_at)}</td>
                          <td data-label="Status">
                            <Badge status={c.status} />
                          </td>
                          <td data-label="Action">
                            <Actions
                              kind="card"
                              row={c}
                              approveStatus="Approved"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === "loans" && (
            <div className="panel">
              {loans.length === 0 ? (
                <p className="muted">No loan applications.</p>
              ) : (
                <div className="txtable-wrap">
                  <table className="txtable">
                    <thead>
                      <tr>
                        <th>Applicant</th>
                        <th>Ref</th>
                        <th>Type</th>
                        <th>Amount</th>
                        <th>APR</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loans.map((l) => (
                        <tr key={l.id}>
                          <td data-label="Applicant">{l.applicant}</td>
                          <td data-label="Ref">{l.ref}</td>
                          <td data-label="Type">{l.type}</td>
                          <td data-label="Amount">
                            {formatCurrency(l.amount)}
                          </td>
                          <td data-label="APR">{l.apr}%</td>
                          <td data-label="Date">{formatDate(l.created_at)}</td>
                          <td data-label="Status">
                            <Badge status={l.status} />
                          </td>
                          <td data-label="Action">
                            <Actions
                              kind="loan"
                              row={l}
                              approveStatus="Active"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === "grants" && (
            <div className="panel">
              {grants.length === 0 ? (
                <p className="muted">No grant applications.</p>
              ) : (
                <div className="txtable-wrap">
                  <table className="txtable">
                    <thead>
                      <tr>
                        <th>Applicant</th>
                        <th>Ref</th>
                        <th>Category</th>
                        <th>Amount</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grants.map((g) => (
                        <tr key={g.id}>
                          <td data-label="Applicant">{g.applicant}</td>
                          <td data-label="Ref">{g.ref}</td>
                          <td data-label="Category">{g.category}</td>
                          <td data-label="Amount">
                            {formatCurrency(g.amount)}
                          </td>
                          <td data-label="Date">{formatDate(g.created_at)}</td>
                          <td data-label="Status">
                            <Badge status={g.status} />
                          </td>
                          <td data-label="Action">
                            <Actions
                              kind="grant"
                              row={g}
                              approveStatus="Approved"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === "test" && <TestFundingPanel />}
          {tab === "wire" && <WireAccountPanel />}
          {tab === "users" && <div className="panel">
            <p className="muted">Registered users and their latest sign-in activity.</p>
            <div className="dc__field" style={{ maxWidth: 480 }}>
              <label htmlFor="admin-users-search">Find a user</label>
              <input id="admin-users-search" type="search" value={userQuery} onChange={(event) => setUserQuery(event.target.value)} placeholder="Search by name or email" />
            </div>
            {visibleUsers.length === 0 ? <p className="muted">No matching customers.</p> : <div className="txtable-wrap">
              <table className="txtable">
                <thead><tr><th>Name</th><th>Email</th><th>Signed up</th><th>Last sign in</th><th>Account</th><th>Action</th></tr></thead>
                <tbody>{visibleUsers.map((user) => <tr key={user.id}>
                  <td data-label="Name">{user.full_name || "—"}</td>
                  <td data-label="Email">{user.email || "—"}</td>
                  <td data-label="Signed up">{formatDate(user.created_at)}</td>
                  <td data-label="Last sign in">{user.last_sign_in_at ? formatDate(user.last_sign_in_at) : "Never"}</td>
                  <td data-label="Account">{user.is_restricted ? <Badge status="Restricted" /> : <Badge status="Active" />}</td>
                  <td data-label="Action"><button type="button" className={`btn ${user.is_restricted ? "btn--primary" : "btn--outline admin__btn--no"} admin__btn`} disabled={busyId === user.id} onClick={() => toggleRestriction(user)}>{busyId === user.id ? "Saving…" : user.is_restricted ? "Restore access" : "Restrict account"}</button></td>
                </tr>)}</tbody>
              </table>
            </div>}
          </div>}
          {tab === "transactions" && <div className="panel">
            <p className="muted">Transactions over the review threshold are held from available balances until approved. Posted transactions can be edited or reversed.</p>
            <form onSubmit={saveReviewThreshold} className="admin__actions" style={{ margin: "16px 0 20px" }}>
              <div className="dc__field" style={{ maxWidth: 240, margin: 0 }}>
                <label htmlFor="transaction-review-threshold">Review transactions above</label>
                <div className="dc__amount"><span>$</span><input id="transaction-review-threshold" type="number" min="0" step="0.01" value={reviewThreshold} onChange={(event) => setReviewThreshold(event.target.value)} required /></div>
              </div>
              <button type="submit" className="btn btn--primary admin__btn" disabled={thresholdBusy}>{thresholdBusy ? "Saving…" : "Save threshold"}</button>
              <button type="button" className="btn btn--outline admin__btn" onClick={reloadTransactions}>Refresh</button>
            </form>
            <div className="dc__field" style={{ maxWidth: 480 }}>
              <label htmlFor="admin-transactions-search">Find a transaction</label>
              <input id="admin-transactions-search" type="search" value={transactionQuery} onChange={(event) => setTransactionQuery(event.target.value)} placeholder="Search name, email, account, or description" />
            </div>
            {transactions.length === 0 ? <p className="muted">No transactions found.</p> : <div className="txtable-wrap">
              <table className="txtable">
                <thead><tr><th>User</th><th>Account</th><th>Description</th><th>Date</th><th>Type</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>{transactions.filter((row) => `${row.user_name || ""} ${row.user_email || ""} ${row.account_name || ""} ${row.description || ""}`.toLowerCase().includes(transactionQuery.trim().toLowerCase())).map((row) => <tr key={row.id}>
                  <td data-label="User">{row.user_name || "Customer"}<br /><small>{row.user_email || ""}</small></td>
                  <td data-label="Account">{row.account_name || "—"}</td>
                  <td data-label="Description">{row.description || "Transaction"}</td>
                  <td data-label="Date">{formatDate(row.created_at)}</td>
                  <td data-label="Type">{row.type === "credit" ? "Credit" : "Debit"}</td>
                  <td data-label="Amount">{formatCurrency(row.amount)}</td>
                  <td data-label="Status">{row.status === "pending_review" ? "Under review" : row.status === "reversed" ? "Reversed" : row.status === "declined" ? "Declined" : "Posted"}</td>
                  <td data-label="Action"><span className="admin__actions">
                    {row.status === "pending_review" && <>
                      <button type="button" className="btn btn--primary admin__btn" disabled={busyId === row.id} onClick={() => handleTransactionDecision(row, "approve")}>{busyId === row.id ? "Working…" : "Approve"}</button>
                      <button type="button" className="btn btn--outline admin__btn admin__btn--no" disabled={busyId === row.id} onClick={() => handleTransactionDecision(row, "decline")}>Decline</button>
                    </>}
                    {row.status === "posted" && <>
                      {!row.reversal_of && <button type="button" className="btn btn--outline admin__btn" onClick={() => editTransaction(row)}>Edit</button>}
                      {!row.reversal_of && <button type="button" className="btn btn--outline admin__btn admin__btn--no" disabled={busyId === row.id} onClick={() => handleTransactionReverse(row)}>Reverse</button>}
                      {row.reversal_of && <span className="muted">Reversal entry</span>}
                    </>}
                    {row.status === "declined" && <span className="muted">No balance change</span>}
                    {row.status === "reversed" && <span className="muted">See reversal entry</span>}
                  </span></td>
                </tr>)}</tbody>
              </table>
            </div>}
          </div>}
          {tab === "support" && <div className="admin-support-layout">
            <section className="panel admin-support-list" aria-label="Support tickets">
              <div className="loan__form-head">
                <h2>Support tickets</h2>
                <button type="button" className="btn btn--outline admin__btn" onClick={() => reloadSupportTickets().catch((err) => setError(err.message))}>Refresh</button>
              </div>
              {supportTickets.length === 0 ? <p className="muted">No support tickets found.</p> : <div className="tkt__list">
                {supportTickets.map((ticket) => {
                  const customer = users.find((user) => user.id === ticket.user_id);
                  return <button key={ticket.id} type="button" className={`tkt__row${activeSupportTicketId === ticket.id ? " is-active" : ""}`} onClick={() => { setActiveSupportTicketId(ticket.id); setSupportReply(""); setError(""); }}>
                    <span className="tkt__info"><strong>{ticket.subject}</strong><small>{ticket.ref} · {customer?.full_name || customer?.email || "Customer"} · {formatDate(ticket.created_at)}</small></span>
                    <span className={`tkt__status tkt__status--${ticket.status.toLowerCase()}`}>{ticket.status.toUpperCase()}</span>
                  </button>;
                })}
              </div>}
            </section>
            {(() => {
              const ticket = supportTickets.find((row) => row.id === activeSupportTicketId);
              if (!ticket) return <section className="panel admin-support-detail"><p className="muted">Select a ticket to read and reply.</p></section>;
              const customer = users.find((user) => user.id === ticket.user_id);
              return <section className="panel admin-support-detail" aria-label={`Ticket ${ticket.ref}`}>
                <div className="loan__form-head"><h2>{ticket.subject}</h2><Badge status={ticket.status} /></div>
                <p className="muted">{ticket.ref} · {customer?.full_name || "Customer"}{customer?.email ? ` (${customer.email})` : ""} · {formatDate(ticket.created_at)}{ticket.category ? ` · ${ticket.category}` : ""}{ticket.priority ? ` · ${ticket.priority} priority` : ""}</p>
                <div className="tkt__thread">
                  <div className="tkt__msg"><small>Customer · {formatDate(ticket.created_at)}</small><p>{ticket.message}</p></div>
                  {ticket.replies.map((reply) => <div key={reply.id} className={`tkt__msg${reply.author_role === "admin" ? " tkt__msg--admin" : ""}`}><small>{reply.author_role === "admin" ? "Support team" : "Customer"} · {formatDate(reply.created_at)}</small><p>{reply.body}</p></div>)}
                </div>
                {ticket.status === "Open" && <form className="tkt__reply" onSubmit={replyToSupportTicket}>
                  <input aria-label="Reply to customer" value={supportReply} onChange={(event) => setSupportReply(event.target.value)} placeholder="Write a reply to the customer" required />
                  <button type="submit" className="btn btn--primary" disabled={busyId === ticket.id}>{busyId === ticket.id ? "Sending…" : "Send reply"}</button>
                </form>}
                <button type="button" className="btn btn--outline admin__btn" style={{ marginTop: 12 }} disabled={busyId === ticket.id} onClick={() => toggleSupportTicketStatus(ticket)}>{ticket.status === "Open" ? "Close ticket" : "Reopen ticket"}</button>
              </section>;
            })()}
          </div>}
          {editingTransaction && tab === "transactions" && <div className="panel" style={{ maxWidth: 620 }}>
            <h2>Edit transaction</h2>
            <form onSubmit={saveTransaction} className="loan__form">
              <div className="dc__field"><label htmlFor="admin-edit-type">Type</label><select id="admin-edit-type" value={editingTransaction.type} onChange={(e) => setEditingTransaction({ ...editingTransaction, type: e.target.value })}><option value="credit">Credit</option><option value="debit">Debit</option></select></div>
              <div className="dc__field"><label htmlFor="admin-edit-amount">Amount</label><input id="admin-edit-amount" type="number" min="0.01" step="0.01" value={editingTransaction.amount} onChange={(e) => setEditingTransaction({ ...editingTransaction, amount: e.target.value })} required /></div>
              <div className="dc__field"><label htmlFor="admin-edit-description">Description</label><input id="admin-edit-description" maxLength="500" value={editingTransaction.description} onChange={(e) => setEditingTransaction({ ...editingTransaction, description: e.target.value })} /></div>
              <div className="dc__field"><label htmlFor="admin-edit-date">Date and time</label><input id="admin-edit-date" type="datetime-local" value={editingTransaction.created_at} onChange={(e) => setEditingTransaction({ ...editingTransaction, created_at: e.target.value })} required /></div>
              <div className="admin__actions"><button type="submit" className="btn btn--primary" disabled={busyId === editingTransaction.id}>{busyId === editingTransaction.id ? "Saving…" : "Save changes"}</button><button type="button" className="btn btn--outline" disabled={busyId === editingTransaction.id} onClick={() => setEditingTransaction(null)}>Cancel</button></div>
            </form>
          </div>}
        </>
      )}
    </div>
  );
}
