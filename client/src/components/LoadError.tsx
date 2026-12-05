import { AlertTriangle, RefreshCw } from 'lucide-react';
import { tr } from '../lib/i18n';

export default function LoadError({ message, onRetry, retrying }: { message: string; onRetry?: () => void; retrying?: boolean }) {
  return <div className="notice error-notice" role="alert">
    <span className="error-notice-copy"><AlertTriangle size={17}/><span>{message || tr('Could not load these records.')}</span></span>
    {onRetry && <button type="button" className="secondary-btn" onClick={onRetry} disabled={retrying}><RefreshCw size={15}/> {retrying ? tr('Retrying…') : tr('Try again')}</button>}
  </div>;
}
