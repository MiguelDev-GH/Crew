import React from 'react';

interface ConfirmModalProps {
  command: string | null;
  message?: string;
  onConfirm: () => void;
  onCancel: () => void;
  isOpen: boolean;
}

export default function ConfirmModal({ command, message, isOpen, onConfirm, onCancel }: ConfirmModalProps) {
  if (!isOpen || !command) return null;

  return (
    <div className="settings-modal-overlay">
      <div className="settings-modal" style={{ zIndex: 1000 }}>
        <h2>Confirm System Action</h2>
        {message && <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem', fontSize: '0.9rem' }}>{message}</p>}
        <p>Command to execute:</p>
        <pre style={{ background: 'var(--bg-dark)', padding: '0.5rem', borderRadius: '8px', wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>{command}</pre>
        <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
          <button className="close-modal-btn" onClick={onCancel}>Cancel</button>
          <button className="close-modal-btn" style={{ background: 'var(--accent-color)', color: '#fff' }} onClick={onConfirm}>Run</button>
        </div>
      </div>
    </div>
  );
}
