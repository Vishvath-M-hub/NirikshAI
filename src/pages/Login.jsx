import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  BrainCircuit,
  Eye,
  EyeOff,
  FileCheck,
  Lock,
  Search,
  Sparkles,
  User,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { loginUser, registerDemoUsers } from '../api/auth.js';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || '/';

  const [selectedRole, setSelectedRole] = useState('institution'); // 'institution' | 'aicte_official' | 'processing_official'
  const [username, setUsername] = useState('institution1');
  const [password, setPassword] = useState('inst@2026');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedMsg, setSeedMsg] = useState('');

  function handleRoleToggle(role) {
    setSelectedRole(role);
    setError('');
    if (role === 'institution') {
      setUsername('institution1');
      setPassword('inst@2026');
    } else if (role === 'aicte_official') {
      setUsername('official1');
      setPassword('aicte@2026');
    } else {
      setUsername('processor1');
      setPassword('proc@2026');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const userData = await loginUser(username.trim(), password);
      login(userData);
      if (userData.role === 'aicte_official') {
        navigate('/aicte-dashboard', { replace: true });
      } else if (userData.role === 'processing_official') {
        navigate('/processor-dashboard', { replace: true });
      } else {
        navigate(from === '/login' ? '/' : from, { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Login failed. Check credentials.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSeedUsers() {
    setSeeding(true);
    setSeedMsg('');
    try {
      const r = await registerDemoUsers();
      setSeedMsg(r.message || 'Demo users created.');
    } catch (err) {
      setSeedMsg(`Error: ${err.message}`);
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="login-split-page">
      {/* Left Promotional Banner */}
      <div className="login-left-banner">
        <div className="login-brand-group">
          <div className="login-brand-icon-wrapper">
            <span className="login-logo-n">N</span>
          </div>
          <div>
            <h1 className="login-brand-heading">
              Niriksh<span className="login-brand-accent">AI</span>
            </h1>
            <p className="login-brand-subtags">Inspect · Verify · Ensure</p>
          </div>
        </div>

        <div className="login-hero-block">
          <h2 className="login-hero-title">
            AI-Powered Compliance Portal<br />for AICTE Approvals
          </h2>
          <p className="login-hero-subtitle">
            Pre-submission PDF fraud &amp; completeness verification, AICTE review,
            and multi-stage Processing Official routing.
          </p>
        </div>

        <div className="login-features-list">
          <div className="login-feature-item">
            <div className="feature-icon-box">
              <BrainCircuit size={20} className="text-blue" />
            </div>
            <div className="feature-item-text">
              <h4>Pre-AICTE AI PDF Verification</h4>
              <p>Detects missing documents, faults &amp; fraud before submission</p>
            </div>
          </div>

          <div className="login-feature-item">
            <div className="feature-icon-box">
              <Search size={20} className="text-blue" />
            </div>
            <div className="feature-item-text">
              <h4>Regulatory Knowledge Assistant</h4>
              <p>Grounded in AICTE Approval Process Handbook citations</p>
            </div>
          </div>

          <div className="login-feature-item">
            <div className="feature-icon-box">
              <FileCheck size={20} className="text-blue" />
            </div>
            <div className="feature-item-text">
              <h4>3-Tier Official Routing</h4>
              <p>Institution → AICTE Official → Processing Official → Final Decision</p>
            </div>
          </div>

          <div className="login-feature-item">
            <div className="feature-icon-box">
              <Zap size={20} className="text-blue" />
            </div>
            <div className="feature-item-text">
              <h4>Faster, Data-Driven Decisions</h4>
              <p>With Complete Audit Traceability</p>
            </div>
          </div>
        </div>

        <div className="login-left-footer">
          <p className="login-empower-text">
            Empowering Quality Education<br />
            Through Trust and Technology
          </p>
        </div>
      </div>

      {/* Right Login Card */}
      <div className="login-right-section">
        <div
          className="login-bg-image-layer"
          style={{ backgroundImage: `url('/landing-bg.png')` }}
          aria-hidden="true"
        />
        <div className="login-bg-tint-overlay" aria-hidden="true" />

        <div className="aicte-authority-tag">
          <strong>All India Council for Technical Education</strong>
          <span>Towards a Quality Technical Education Ecosystem</span>
        </div>

        <div className="login-card-container">
          <div className="login-card-header">
            <h3>Welcome to Niriksh<span className="accent-orange">AI</span></h3>
            <p>Sign in to continue to the AICTE Compliance Portal</p>
          </div>

          {/* 3-Role Toggle Selector */}
          <div className="login-role-tabs">
            <button
              type="button"
              className={`role-tab-btn ${selectedRole === 'institution' ? 'active' : ''}`}
              onClick={() => handleRoleToggle('institution')}
            >
              Institution
            </button>
            <button
              type="button"
              className={`role-tab-btn ${selectedRole === 'aicte_official' ? 'active' : ''}`}
              onClick={() => handleRoleToggle('aicte_official')}
            >
              AICTE Official
            </button>
            <button
              type="button"
              className={`role-tab-btn ${selectedRole === 'processing_official' ? 'active' : ''}`}
              onClick={() => handleRoleToggle('processing_official')}
            >
              Processing Official
            </button>
          </div>

          {error && (
            <div className="login-error-alert" role="alert">
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="login-form-body">
            <div className="login-input-group">
              <label htmlFor="login-username">Username</label>
              <div className="input-with-icon">
                <User size={18} className="input-leading-icon" />
                <input
                  id="login-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  required
                />
              </div>
            </div>

            <div className="login-input-group">
              <label htmlFor="login-password">Password</label>
              <div className="input-with-icon">
                <Lock size={18} className="input-leading-icon" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="login-form-options">
              <label className="remember-checkbox-label">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>Remember me</span>
              </label>
              <span className="forgot-password-link">Forgot password?</span>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="login-primary-submit-btn"
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          <div className="login-divider-row">
            <span>DEMO CREDENTIALS</span>
          </div>

          <button
            type="button"
            onClick={handleSeedUsers}
            disabled={seeding}
            className="login-secondary-demo-btn"
          >
            <Sparkles size={16} />
            <span>{seeding ? 'Setting up…' : 'Verify Demo Users Ready'}</span>
          </button>
          {seedMsg && <p className="seed-feedback-msg">{seedMsg}</p>}
        </div>
      </div>
    </div>
  );
}
