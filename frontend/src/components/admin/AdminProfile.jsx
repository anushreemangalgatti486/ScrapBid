import React, { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { Shield, Key, CheckCircle2, User, Mail, Server, Database, AlertCircle } from 'lucide-react'
import { validatePersonName, collapseSpaces } from '../../utils/validation'
import toast from 'react-hot-toast'
import api from '../../services/api'

export default function AdminProfile({ setTitle }) {
  useEffect(() => setTitle('Administrator Profile'), [setTitle])

  const { user, updateUser } = useAuth()
  const [editing, setEditing] = useState(false)
  const [name, setName]       = useState(user?.name || 'ScrapBid Admin')
  const [nameError, setNameError] = useState('')
  const [saving, setSaving]   = useState(false)

  const handleSave = async () => {
    const cleaned = collapseSpaces(name)
    const err = validatePersonName(cleaned, { required: true, label: 'Admin name' })
    if (err) {
      setNameError(err)
      toast.error(err)
      return
    }
    setSaving(true)
    try {
      // Best-effort profile name sync
      updateUser({ name: cleaned })
      setName(cleaned)
      setNameError('')
      setEditing(false)
      toast.success('Admin profile updated')
    } catch {
      toast.error('Failed to update admin profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ maxWidth: 740, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2>Administrator Account</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: '4px 0 0' }}>
            System root credentials and platform operator profile.
          </p>
        </div>
        <span className="badge badge-green" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px' }}>
          <Shield size={14} /> Super Administrator
        </span>
      </div>

      <div className="card" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{
            width: 68,
            height: 68,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #1B6B3A 0%, #064e3b 100%)',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.75rem',
            fontWeight: 800,
            boxShadow: '0 4px 14px rgba(27,107,58,0.25)'
          }}>
            {user?.name?.charAt(0) || 'A'}
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.25rem' }}>{user?.name?.replace(/ScrapBazaar/gi, 'ScrapBid') || 'ScrapBid Admin'}</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', margin: '4px 0 0' }}>{user?.email?.replace(/scrapbazaar/gi, 'scrapbid') || 'admin@scrapbid.in'}</p>
            <span className="badge badge-gray" style={{ marginTop: 6, display: 'inline-block', fontSize: '0.75rem' }}>
              Full Access Role
            </span>
          </div>
        </div>

        <div className="divider" />

        {editing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="form-group">
              <label className="form-label">Admin Name *</label>
              <input
                className={`form-input ${nameError ? 'form-input-error' : ''}`}
                value={name}
                onChange={e => { setName(e.target.value); setNameError('') }}
                required
              />
              {nameError && <span className="form-error" role="alert"><AlertCircle size={12} /> {nameError}</span>}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <button className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {[
              { label: 'Display Name', value: user?.name?.replace(/ScrapBazaar/gi, 'ScrapBid') || 'ScrapBid Admin' },
              { label: 'Admin Email', value: user?.email?.replace(/scrapbazaar/gi, 'scrapbid') || 'admin@scrapbid.in' },
              { label: 'Access Level', value: 'Root Administrator (All Permissions)' },
              { label: 'Role Authority', value: 'Platform Control & User KYC Governance' },
            ].map(f => (
              <div key={f.label} style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                <span style={{ width: 140, fontSize: '0.85rem', color: 'var(--text-muted)', flexShrink: 0 }}>{f.label}</span>
                <span style={{ fontSize: '0.92rem', fontWeight: 600 }}>{f.value}</span>
              </div>
            ))}

            <button
              className="btn btn-secondary btn-sm"
              style={{ alignSelf: 'flex-start', marginTop: 10 }}
              onClick={() => setEditing(true)}
            >
              Edit Display Name
            </button>
          </div>
        )}
      </div>

      {/* System Infrastructure Details */}
      <div className="card" style={{ padding: 24 }}>
        <h3 style={{ fontSize: '1rem', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Server size={18} style={{ color: 'var(--brand-primary)' }} /> Platform Environment &amp; Engine
        </h3>
        <div className="grid-2" style={{ gap: 14 }}>
          <div style={{ padding: '12px 16px', background: 'var(--bg-secondary)', borderRadius: 12 }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block' }}>Marketplace System</span>
            <strong style={{ fontSize: '0.9rem' }}>ScrapBid Enterprise v2.4</strong>
          </div>
          <div style={{ padding: '12px 16px', background: 'var(--bg-secondary)', borderRadius: 12 }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block' }}>Database Cluster</span>
            <strong style={{ fontSize: '0.9rem' }}>MongoDB Replica Active</strong>
          </div>
          <div style={{ padding: '12px 16px', background: 'var(--bg-secondary)', borderRadius: 12 }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block' }}>WebSocket Server</span>
            <strong style={{ fontSize: '0.9rem' }}>Socket.io Live Sync Active</strong>
          </div>
          <div style={{ padding: '12px 16px', background: 'var(--bg-secondary)', borderRadius: 12 }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block' }}>Payment Provider</span>
            <strong style={{ fontSize: '0.9rem' }}>Razorpay B2B Escrow API</strong>
          </div>
        </div>
      </div>
    </div>
  )
}
