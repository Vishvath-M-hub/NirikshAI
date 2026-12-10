import { useMemo, useState } from 'react';
import { Download, FileCheck2, FlaskConical, Plus, ShieldAlert, ChevronDown, ChevronUp } from 'lucide-react';
import {
  createSamplePdfFile,
  downloadSamplePdf,
  getSampleDocumentCatalog,
} from '../utils/samplePdfGenerator.js';

export default function SampleDocumentKit({
  context = {},
  onAttachFiles,
  disabled = false,
  defaultOpen = false,
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const catalog = useMemo(() => getSampleDocumentCatalog(context), [
    context.institutionName,
    context.institutionCode,
    context.state,
    context.city,
    context.programme,
  ]);

  const cleanSamples = catalog.filter((s) => s.group === 'clean');
  const problemSamples = catalog.filter((s) => s.group === 'problem');

  function handleAttachSingle(spec) {
    if (disabled || !onAttachFiles) return;
    const file = createSamplePdfFile(spec);
    onAttachFiles([file]);
  }

  function handleAttachAllClean() {
    if (disabled || !onAttachFiles) return;
    const files = cleanSamples.map((spec) => createSamplePdfFile(spec));
    onAttachFiles(files);
  }

  return (
    <div
      style={{
        marginTop: '1.25rem',
        border: '1px solid #cbd5e1',
        borderRadius: '10px',
        background: '#f8fafc',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '0.85rem 1.15rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#eff6ff',
          borderBottom: isOpen ? '1px solid #bfdbfe' : 'none',
          cursor: 'pointer',
        }}
        onClick={() => setIsOpen((v) => !v)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <FlaskConical size={18} style={{ color: '#2563eb' }} />
          <div>
            <strong style={{ fontSize: '0.9rem', color: '#1e3a5f' }}>
              Sample PDF Document Test Kit (Download or One-Click Attach)
            </strong>
            <p style={{ margin: 0, fontSize: '0.78rem', color: '#475569' }}>
              Test the AI with valid AICTE documents or specific fraud/missing-data PDFs — each generates a distinct AI report.
            </p>
          </div>
        </div>
        <button
          type="button"
          style={{
            background: 'white',
            border: '1px solid #bfdbfe',
            borderRadius: '6px',
            padding: '4px 10px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '0.78rem',
            fontWeight: 600,
            color: '#1d4ed8',
            cursor: 'pointer',
          }}
        >
          <span>{isOpen ? 'Hide Kit' : 'Open Sample Kit'}</span>
          {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {isOpen && (
        <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {/* Clean Kit */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FileCheck2 size={16} style={{ color: '#059669' }} />
                <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#065f46' }}>
                  Valid / Clean Required Document Set ({cleanSamples.length} PDFs)
                </span>
              </div>
              {onAttachFiles && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleAttachAllClean}
                  style={{
                    background: '#059669',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '0.4rem 0.85rem',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: disabled ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Plus size={14} />
                  <span>Attach All {cleanSamples.length} Clean PDFs</span>
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.65rem' }}>
              {cleanSamples.map((spec) => (
                <SampleItemCard
                  key={spec.id}
                  spec={spec}
                  disabled={disabled}
                  onAttach={onAttachFiles ? () => handleAttachSingle(spec) : null}
                  onDownload={() => downloadSamplePdf(spec)}
                />
              ))}
            </div>
          </div>

          {/* Problem / Fraud / Missing Data Kit */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '0.6rem' }}>
              <ShieldAlert size={16} style={{ color: '#dc2626' }} />
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#991b1b' }}>
                Problematic / Fraud / Missing-Data Test PDFs (Triggers Different AI Fault Reports)
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.65rem' }}>
              {problemSamples.map((spec) => (
                <SampleItemCard
                  key={spec.id}
                  spec={spec}
                  disabled={disabled}
                  onAttach={onAttachFiles ? () => handleAttachSingle(spec) : null}
                  onDownload={() => downloadSamplePdf(spec)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SampleItemCard({ spec, disabled, onAttach, onDownload }) {
  const toneColors =
    spec.badgeTone === 'green'
      ? { bg: '#dcfce7', text: '#15803d' }
      : spec.badgeTone === 'red'
        ? { bg: '#fee2e2', text: '#b91c1c' }
        : { bg: '#fef3c7', text: '#b45309' };

  return (
    <div
      style={{
        background: 'white',
        border: '1px solid #e2e8f0',
        borderRadius: '8px',
        padding: '0.75rem',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '0.5rem',
      }}
    >
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px', marginBottom: '4px' }}>
          <strong style={{ fontSize: '0.8rem', color: '#0f172a', lineHeight: 1.3 }}>{spec.title}</strong>
          <span
            style={{
              background: toneColors.bg,
              color: toneColors.text,
              fontSize: '0.68rem',
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: '4px',
              whiteSpace: 'nowrap',
            }}
          >
            {spec.badge}
          </span>
        </div>
        <p style={{ margin: 0, fontSize: '0.74rem', color: '#64748b', lineHeight: 1.35 }}>
          {spec.description}
        </p>
      </div>

      <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
        {onAttach && (
          <button
            type="button"
            disabled={disabled}
            onClick={onAttach}
            style={{
              flex: 1,
              background: '#eff6ff',
              color: '#1d4ed8',
              border: '1px solid #bfdbfe',
              borderRadius: '5px',
              padding: '4px 8px',
              fontSize: '0.74rem',
              fontWeight: 600,
              cursor: disabled ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
            }}
          >
            <Plus size={12} />
            <span>Attach</span>
          </button>
        )}
        <button
          type="button"
          onClick={onDownload}
          style={{
            background: '#f8fafc',
            color: '#334155',
            border: '1px solid #cbd5e1',
            borderRadius: '5px',
            padding: '4px 8px',
            fontSize: '0.74rem',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          <Download size={12} />
          <span>PDF</span>
        </button>
      </div>
    </div>
  );
}
