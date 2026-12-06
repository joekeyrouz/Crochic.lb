import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import {
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  FolderOpen,
  ShoppingBag,
  Users,
  Settings as SettingsIcon,
  Store,
  X,
  Star,
  Bell,
  Palette,
  ImagePlus,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { trpc } from "@/providers/trpc-client";

const NAV = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/admin/products", label: "Products", icon: Package },
  { to: "/admin/categories", label: "Collections", icon: FolderOpen },
  { to: "/admin/orders", label: "Orders", icon: ShoppingBag },
  { to: "/admin/custom-requests", label: "Custom Requests", icon: Palette },
  { to: "/admin/custom-gallery", label: "Custom Gallery", icon: ImagePlus },
  { to: "/admin/customers", label: "Customers", icon: Users },
  { to: "/admin/settings", label: "Settings", icon: SettingsIcon },
  { to: "/admin/reviews", label: "Reviews", icon: Star },
];

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");

  const rawData = window.atob(base64);

  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
}

export function AdminLayout() {
  const { user, isLoading, logout } = useAuth({
    redirectPath: "/admin/login",
  });
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  useEffect(() => {
    if (!toast) return;

    const timeout = window.setTimeout(() => {
      setToast(null);
    }, 3500);

    return () => window.clearTimeout(timeout);
  }, [toast]);

  const utils = trpc.useUtils();

  const { refetch: refetchPushPublicKey } =
    trpc.admin.getPushPublicKey.useQuery(undefined, {
      enabled: false,
    });

  const registerPushSubscription =
    trpc.admin.registerPushSubscription.useMutation();

  const { data: notifications = [] } = trpc.admin.notifications.useQuery(
    undefined,
    {
      refetchInterval: 15000,
    },
  );

  const { data: unreadCount = 0 } = trpc.admin.unreadNotificationCount.useQuery(
    undefined,
    {
      refetchInterval: 15000,
    },
  );

  const markNotificationRead = trpc.admin.markNotificationRead.useMutation({
    onSuccess: () => {
      utils.admin.notifications.invalidate();
      utils.admin.unreadNotificationCount.invalidate();
    },
  });

  const { data: hasAdminSession, isLoading: isAdminSessionLoading } =
    trpc.auth.adminSessionStatus.useQuery();

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  const enableBrowserNotifications = async () => {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setToast({
          message: "Your browser does not support push notifications.",
          type: "error",
        });
        return;
      }

      if (!("Notification" in window)) {
        setToast({
          message: "Your browser does not support notifications.",
          type: "error",
        });
        return;
      }

      const permission = await Notification.requestPermission();

      if (permission !== "granted") {
        setToast({
          message: "Please allow notifications in your browser settings.",
          type: "error",
        });
        return;
      }

      const { data: publicKey } = await refetchPushPublicKey();

      if (!publicKey) {
        throw new Error("Could not retrieve the push notification key.");
      }

      const registration =
        await navigator.serviceWorker.register("/service-worker.js");

      const existingSubscription =
        await registration.pushManager.getSubscription();

      const subscription =
        existingSubscription ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));

      const subscriptionData = subscription.toJSON();

      if (
        !subscriptionData.endpoint ||
        !subscriptionData.keys?.p256dh ||
        !subscriptionData.keys?.auth
      ) {
        throw new Error(
          "The browser returned an incomplete push subscription.",
        );
      }

      await registerPushSubscription.mutateAsync({
        endpoint: subscriptionData.endpoint,
        keys: {
          p256dh: subscriptionData.keys.p256dh,
          auth: subscriptionData.keys.auth,
        },
        deviceName: navigator.userAgent.slice(0, 150),
      });

      setToast({
        message: "Push notifications enabled on this device!",
        type: "success",
      });
    } catch (error) {
      console.error("Failed to enable push notifications:", error);
      setToast({
        message: "Could not enable notifications. Please try again.",
        type: "error",
      });
    }
  };

  if (isLoading || isAdminSessionLoading) {
    return (
      <div className="min-h-screen bg-crochic-cream flex items-center justify-center">
        <p className="font-display text-2xl italic text-crochic-muted animate-pulse">
          CroChic studio…
        </p>
      </div>
    );
  }

  if (!user || user.role !== "admin" || !hasAdminSession) {
    return (
      <div className="min-h-screen bg-crochic-cream flex items-center justify-center p-6">
        <div className="text-center max-w-sm">
          <h1 className="font-display text-4xl mb-4">Admin access</h1>
          <p className="text-crochic-muted text-sm mb-8">
            Sign in with an admin account to manage the CroChic boutique.
          </p>
          <Link
            to="/admin/login"
            className="inline-block bg-crochic-dark text-crochic-cream px-8 py-3.5 text-xs uppercase tracking-[0.2em] hover:bg-crochic-rose transition-colors"
          >
            Admin sign in
          </Link>
          {user && (
            <button
              onClick={logout}
              className="ml-2 inline-block border border-crochic-dark px-8 py-3.5 text-xs uppercase tracking-[0.2em] hover:bg-crochic-dark hover:text-crochic-cream transition-colors"
            >
              Sign out and switch account
            </button>
          )}
          <Link
            to="/"
            className="block mt-4 text-xs text-crochic-muted hover:text-crochic-rose"
          >
            ← Back to the boutique
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 top-5 z-[100] flex items-center gap-3 rounded-xl border px-5 py-4 shadow-xl ${
            toast.type === "success"
              ? "border-green-200 bg-white text-green-800"
              : "border-red-200 bg-white text-red-700"
          }`}
        >
          <span className="text-lg">
            {toast.type === "success" ? "✓" : "!"}
          </span>
          <p className="text-sm font-medium">{toast.message}</p>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="ml-2 text-lg opacity-60 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}
      <div className="min-h-[100svh] bg-crochic-cream lg:flex">
        {mobileNavOpen && (
          <button
            type="button"
            aria-label="Close admin menu"
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            onClick={() => setMobileNavOpen(false)}
          />
        )}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex w-[min(18rem,85vw)] flex-col bg-crochic-dark text-crochic-cream/80 transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-60 lg:translate-x-0",
            mobileNavOpen ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <div className="p-6 border-b border-white/10">
            <div className="flex items-start justify-between">
              <div>
                <Link
                  to="/"
                  className="font-display text-2xl text-crochic-cream"
                >
                  Cro<span className="italic text-crochic-blush">Chic</span>
                </Link>
                <p className="text-[10px] uppercase tracking-[0.2em] text-crochic-cream/40 mt-1">
                  Studio admin
                </p>
              </div>
              <button
                type="button"
                className="rounded p-2 hover:bg-white/10 lg:hidden"
                aria-label="Close admin menu"
                onClick={() => setMobileNavOpen(false)}
              >
                <X className="size-5" />
              </button>
            </div>
          </div>
          <nav className="flex-1 p-4 space-y-1">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 px-4 py-3 text-sm rounded-sm transition-colors",
                    isActive
                      ? "bg-crochic-rose/90 text-white"
                      : "hover:bg-white/10",
                  )
                }
              >
                <n.icon className="w-4 h-4" />
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="p-4 border-t border-white/10 space-y-1">
            <Link
              to="/"
              className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-white/10 rounded-sm"
            >
              <Store className="w-4 h-4" /> View boutique
            </Link>
            <button
              onClick={logout}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-white/10 rounded-sm text-left"
            >
              <LogOut className="w-4 h-4" /> Sign out
            </button>
          </div>
        </aside>
        <main className="min-w-0 px-4 py-5 sm:px-6 lg:flex-1 lg:p-8 xl:p-12">
          <div className="mb-5 flex items-center justify-between">
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-crochic-blush bg-white px-3 text-sm lg:hidden"
              aria-label="Open admin menu"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="size-4" />
              Menu
            </button>

            <span className="font-display text-lg text-crochic-dark lg:hidden">
              Studio
            </span>

            <button
              type="button"
              onClick={enableBrowserNotifications}
              className="mr-2 inline-flex h-11 items-center rounded-md border border-crochic-blush bg-white px-3 text-xs text-crochic-dark hover:bg-crochic-blush/20"
            >
              Enable Alerts
            </button>

            <div className="relative ml-auto">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((open) => !open)}
                className="relative inline-flex size-11 items-center justify-center rounded-md border border-crochic-blush bg-white text-crochic-dark hover:bg-crochic-blush/20"
              >
                <Bell className="size-5" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-crochic-rose text-[10px] text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-md border border-crochic-blush bg-white p-3 shadow-xl">
                  <h3 className="mb-3 font-display text-lg text-crochic-dark">
                    Notifications
                  </h3>

                  {notifications.length === 0 ? (
                    <p className="py-5 text-center text-sm text-crochic-muted">
                      No notifications yet.
                    </p>
                  ) : (
                    <div className="max-h-80 space-y-2 overflow-y-auto">
                      {notifications.map((notification) => (
                        <button
                          key={notification.id}
                          type="button"
                          onClick={() => {
                            if (!notification.isRead) {
                              markNotificationRead.mutate({
                                id: notification.id,
                              });
                            }
                          }}
                          className={cn(
                            "w-full rounded-sm p-3 text-left transition-colors hover:bg-crochic-cream",
                            notification.isRead
                              ? "bg-white"
                              : "bg-crochic-blush/20",
                          )}
                        >
                          <p className="text-sm font-medium text-crochic-dark">
                            {notification.title}
                          </p>
                          <p className="mt-1 text-xs text-crochic-muted">
                            {notification.message}
                          </p>
                          {!notification.isRead && (
                            <span className="mt-2 block text-[10px] uppercase tracking-wider text-crochic-rose">
                              New · Click to mark as read
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <Outlet />
        </main>
      </div>
    </>
  );
}
