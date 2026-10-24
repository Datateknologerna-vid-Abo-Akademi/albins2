import { Navigate } from 'react-router-dom'

/**
 * The old client rendered <Navigate to="/" /> for every unmatched path. The
 * router does the same here, including for a direct request.
 */
export default function NotFound() {
  return <Navigate to="/" replace />
}
