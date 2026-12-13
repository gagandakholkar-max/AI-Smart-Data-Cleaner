import { useEffect, useState } from 'react';
import { Shield, Users, Activity } from 'lucide-react';
import {
  loadAllUsersAdmin,
  loadAuditLogs,
  updateUserRoleOrStatusAdmin,
} from '../lib/firestoreService.ts';
import type {
  AuditLogRecord,
  CleaningHistoryRecord,
  DatasetRecord,
  UserProfile,
} from '../types/cleaner.ts';

interface AdminConsoleViewProps {
  currentUserUid: string;
  datasets: DatasetRecord[];
  history: CleaningHistoryRecord[];
}

export function AdminConsoleView({
  currentUserUid,
  datasets,
  history,
}: AdminConsoleViewProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);

  const fetchAdminData = async () => {
    setLoading(true);
    try {
      const [u, logs] = await Promise.all([loadAllUsersAdmin(), loadAuditLogs(true)]);
      setUsers(u);
      setAuditLogs(logs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAdminData();
  }, []);

  const handleToggleRole = async (target: UserProfile) => {
    if (target.uid === currentUserUid) return;
    setUpdatingUid(target.uid);
    try {
      const nextRole = target.role === 'admin' ? 'user' : 'admin';
      await updateUserRoleOrStatusAdmin(target, { role: nextRole });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u))
      );
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleToggleStatus = async (target: UserProfile) => {
    if (target.uid === currentUserUid) return;
    setUpdatingUid(target.uid);
    try {
      const nextStatus = target.status === 'active' ? 'suspended' : 'active';
      await updateUserRoleOrStatusAdmin(target, { status: nextStatus });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, status: nextStatus } : u))
      );
    } finally {
      setUpdatingUid(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Administrator Console</h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage registered user roles, monitor platform-wide dataset volume, and review security audit logs.
        </p>
      </div>

      {/* System Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Registered Users</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-2">
            {users.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">System Datasets</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-2">
            {datasets.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Completed Cleaning Jobs</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-2">
            {history.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Audit Events Logged</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-2">
            {auditLogs.length}
          </p>
        </div>
      </div>

      {/* User Management Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <Users className="w-4 h-4 text-teal-700" />
          <h2 className="text-base font-semibold text-slate-900">User Management</h2>
        </div>

        {loading ? (
          <div className="p-6 space-y-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Files Uploaded</th>
                  <th className="py-3 px-4 text-right">Records Processed</th>
                  <th className="py-3 px-4 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-medium text-slate-900">{u.displayName}</td>
                    <td className="py-3 px-4 text-slate-600">{u.email}</td>
                    <td className="py-3 px-4 capitalize font-medium text-slate-800">{u.role}</td>
                    <td className="py-3 px-4 capitalize">
                      <span
                        className={
                          u.status === 'active' ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'
                        }
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {u.totalFilesUploaded}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {u.totalRecordsProcessed.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {u.uid === currentUserUid ? (
                        <span className="text-slate-400">Current Admin</span>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={updatingUid === u.uid}
                            onClick={() => void handleToggleRole(u)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer"
                          >
                            {u.role === 'admin' ? 'Set User' : 'Make Admin'}
                          </button>
                          <button
                            type="button"
                            disabled={updatingUid === u.uid}
                            onClick={() => void handleToggleStatus(u)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Security & Activity Audit Logs */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <Shield className="w-4 h-4 text-teal-700" />
          <h2 className="text-base font-semibold text-slate-900">Security &amp; Activity Audit Logs</h2>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            <Activity className="w-6 h-6 text-slate-300 mx-auto mb-2" />
            No audit events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">User Email</th>
                  <th className="py-2.5 px-4">Resource ID</th>
                  <th className="py-2.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{log.userEmail}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{log.resourceId}</td>
                    <td className="py-2.5 px-4 text-slate-700">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
