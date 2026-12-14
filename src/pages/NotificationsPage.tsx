import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, Trash2 } from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import type { NotificationItem } from '../types/edupath';

export function NotificationsPage() {
  const { userProfile, authReady } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (!authReady || !userProfile?.uid) return;
    const q = query(
      collection(db, 'notifications'),
      where('uid', '==', userProfile.uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setItems(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<NotificationItem, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );
    return unsub;
  }, [authReady, userProfile?.uid]);

  const markRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
    }
  };

  const removeNotif = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `notifications/${id}`);
    }
  };

  const addStudyReminder = async () => {
    if (!userProfile?.uid) return;
    try {
      await addDoc(collection(db, 'notifications'), {
        uid: userProfile.uid,
        title: 'Weekly Study Milestone Check-in',
        message: 'Review your Learning Roadmap topics and complete one mock interview question today.',
        category: 'ai',
        read: false,
        link: '/learning',
        createdAt: serverTimestamp(),
      });
      toast({ title: 'Reminder added', type: 'success' });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'notifications');
    }
  };

  const visible = filter === 'unread' ? items.filter((i) => !i.read) : items;

  return (
    <AppShell title="Notifications" subtitle="Academic alerts, AI study reminders, and system updates">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg ${
              filter === 'all' ? 'bg-white dark:bg-slate-800 shadow-xs' : 'text-slate-500'
            }`}
          >
            All ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg ${
              filter === 'unread' ? 'bg-white dark:bg-slate-800 shadow-xs' : 'text-slate-500'
            }`}
          >
            Unread ({items.filter((i) => !i.read).length})
          </button>
        </div>

        <button
          type="button"
          onClick={addStudyReminder}
          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Add Study Check-In Reminder
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        {visible.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="w-9 h-9 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
            <p className="text-sm font-semibold">You are all caught up</p>
            <p className="text-xs text-slate-500 mt-1">
              Notifications from academic milestones and AI workflows will appear here.
            </p>
          </div>
        ) : (
          visible.map((item) => (
            <div key={item.id} className="p-5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="capitalize font-medium text-blue-600">{item.category || 'system'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.read ? 'Read' : 'Unread'}</span>
                </div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{item.message}</p>
                {item.link && (
                  <Link to={item.link} className="inline-block mt-2 text-xs font-semibold text-blue-600 hover:underline">
                    Open Module →
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!item.read && (
                  <button
                    type="button"
                    onClick={() => markRead(item.id)}
                    title="Mark as read"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeNotif(item.id)}
                  title="Delete notification"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </AppShell>
  );
}
