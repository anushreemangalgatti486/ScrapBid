import React from 'react'
import { X, ExternalLink, FileText, Image as ImageIcon } from 'lucide-react'
import { getImageUrl } from '../../utils/imageUrl'

export default function EvidenceModal({ isOpen, onClose, title = 'Weighing Scale Evidence', evidenceUrl, notes }) {
  if (!isOpen || !evidenceUrl) return null

  const resolvedUrl = getImageUrl(evidenceUrl)
  const isPdf = /\.pdf($|\?)/i.test(resolvedUrl)

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--bg-card, #ffffff)',
          color: 'var(--text-primary, #0f172a)',
          borderRadius: '16px',
          maxWidth: '700px',
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          border: '1px solid var(--border-light, #e2e8f0)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border-light, #e2e8f0)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {isPdf ? <FileText size={20} color="#2563eb" /> : <ImageIcon size={20} color="#166534" />}
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>{title}</h3>
          </div>
          <button
            onClick={onClose}
            className="btn btn-ghost btn-icon"
            style={{ borderRadius: '50%', padding: 6, cursor: 'pointer', border: 'none', background: 'transparent' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Content Body */}
        <div style={{ padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
          {isPdf ? (
            <div style={{ width: '100%', height: '500px' }}>
              <iframe
                src={resolvedUrl}
                title="Evidence Document"
                style={{ width: '100%', height: '100%', border: 'none', borderRadius: 8 }}
              />
            </div>
          ) : (
            <div style={{ width: '100%', display: 'flex', justifyContent: 'center', background: '#f8fafc', padding: 12, borderRadius: 12 }}>
              <img
                src={resolvedUrl}
                alt="Uploaded Evidence"
                style={{
                  maxWidth: '100%',
                  maxHeight: '550px',
                  objectFit: 'contain',
                  borderRadius: 8,
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                }}
              />
            </div>
          )}

          {notes && (
            <div style={{ width: '100%', background: 'var(--bg-secondary, #f8fafc)', padding: '12px 16px', borderRadius: 8, fontSize: '0.85rem' }}>
              <strong>Notes:</strong> {notes}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid var(--border-light, #e2e8f0)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: 'var(--bg-secondary, #f8fafc)',
          }}
        >
          <a
            href={resolvedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary btn-sm"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
          >
            <ExternalLink size={14} /> Open Full In New Tab
          </a>
          <button className="btn btn-primary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
