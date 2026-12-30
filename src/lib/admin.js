import { supabase } from './supabase'

export async function isAdmin() {
  const { data, error } = await supabase.rpc('is_admin')
  if (error) throw new Error(error.message)
  return Boolean(data)
}

export async function listAdminUsers() {
  const { data, error } = await supabase.rpc('admin_list_users')
  if (error) throw new Error(error.message)
  return data || []
}

export async function listAdminFundingAccounts() {
  const { data, error } = await supabase.rpc('admin_list_funding_accounts')
  if (error) throw new Error(error.message)
  return data || []
}

export async function adminFundAccount({ accountId, amount, description }) {
  const { error } = await supabase.rpc('admin_fund_account', {
    p_account_id: accountId,
    p_amount: Number(amount),
    p_description: description || 'Deposit',
  })
  if (error) throw new Error(error.message)
  return true
}

export async function setUserRestricted(userId, restricted) {
  const { error } = await supabase.rpc('admin_set_user_restriction', {
    p_user_id: userId,
    p_is_restricted: restricted,
  })
  if (error) throw new Error(error.message)
}

export async function listAdminTransactions() {
  const { data, error } = await supabase.rpc('admin_list_transactions')
  if (error) throw new Error(error.message)
  return data || []
}

export async function updateAdminTransaction(transaction) {
  const { error } = await supabase.rpc('admin_update_transaction', {
    p_transaction_id: transaction.id,
    p_type: transaction.type,
    p_amount: Number(transaction.amount),
    p_description: transaction.description,
    p_created_at: transaction.created_at,
  })
  if (error) throw new Error(error.message)
}

export async function getTransactionReviewThreshold() {
  const { data, error } = await supabase.rpc('admin_get_transaction_review_threshold')
  if (error) throw new Error(error.message)
  return Number(data)
}

export async function setTransactionReviewThreshold(threshold) {
  const { error } = await supabase.rpc('admin_set_transaction_review_threshold', { p_threshold: Number(threshold) })
  if (error) throw new Error(error.message)
}

export async function decideAdminTransaction(transactionId, decision) {
  const { error } = await supabase.rpc('admin_decide_transaction', {
    p_transaction_id: transactionId,
    p_decision: decision,
  })
  if (error) throw new Error(error.message)
}

export async function reverseAdminTransaction(transactionId) {
  const { error } = await supabase.rpc('admin_reverse_transaction', { p_transaction_id: transactionId })
  if (error) throw new Error(error.message)
}

export async function setUserAdminRole(userId, isAdmin) {
  const { error } = await supabase.rpc('admin_set_user_role', {
    p_user_id: userId,
    p_is_admin: isAdmin,
  })
  if (error) throw new Error(error.message)
}

export async function getWireAccountNumber() {
  const { data, error } = await supabase.rpc('get_wire_account_number')
  if (error) throw new Error(error.message)
  return data || ''
}

export async function setWireAccountNumber(accountNumber) {
  const { error } = await supabase.rpc('admin_set_wire_account_number', { p_account_number: accountNumber })
  if (error) throw new Error(error.message)
  return true
}

export async function listPaymentMethods() {
  const { data, error } = await supabase.rpc('get_payment_methods')
  if (error) throw new Error(error.message)
  return (data || []).map((row) => ({
    ...row,
    qr_url: row.qr_path ? supabase.storage.from('payment-method-qr').getPublicUrl(row.qr_path).data.publicUrl : '',
  }))
}

export async function savePaymentMethod({ method, address, qrPath }) {
  const { error } = await supabase.rpc('admin_set_payment_method', {
    p_method: method,
    p_address: address,
    p_qr_path: qrPath,
  })
  if (error) throw new Error(error.message)
}

export async function uploadPaymentQr(method, file) {
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a PNG, JPG, or WebP QR image.')
  }
  if (file.size > 5 * 1024 * 1024) throw new Error('Choose a QR image smaller than 5 MB.')
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${method.toLowerCase().replace(/[^a-z0-9]+/g, '-')}/${crypto.randomUUID()}.${extension}`
  const { error } = await supabase.storage.from('payment-method-qr').upload(path, file, {
    contentType: file.type,
    upsert: false,
  })
  if (error) throw new Error(error.message)
  return path
}

export async function listCardApps() {
  const { data, error } = await supabase.rpc('admin_list_card_apps')
  if (error) throw new Error(error.message)
  return data || []
}

export async function listLoanApps() {
  const { data, error } = await supabase.rpc('admin_list_loans')
  if (error) throw new Error(error.message)
  return data || []
}

export async function listGrantApps() {
  const { data, error } = await supabase.rpc('admin_list_grants')
  if (error) throw new Error(error.message)
  return data || []
}

export async function setCardAppStatus(id, status) {
  const { error } = await supabase.rpc('admin_set_card_app_status', { p_id: id, p_status: status })
  if (error) throw new Error(error.message)
  return true
}

export async function setLoanStatus(id, status) {
  const { error } = await supabase.rpc('admin_set_loan_status', { p_id: id, p_status: status })
  if (error) throw new Error(error.message)
  return true
}

export async function setGrantStatus(id, status) {
  const { error } = await supabase.rpc('admin_set_grant_status', { p_id: id, p_status: status })
  if (error) throw new Error(error.message)
  return true
}
