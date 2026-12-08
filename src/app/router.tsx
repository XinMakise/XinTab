import { Suspense, lazy } from "react";

import { HashRouter, Navigate, Route, Routes } from "react-router-dom";

import { PageSkeleton } from "@/shared/ui/skeletons";

const HomePage = lazy(() => import("@/pages/home/ui/Page"));
const BookmarksPage = lazy(() => import("@/pages/bookmarks/ui/Page"));
const NotFoundPage = lazy(() => import("@/pages/not-found/ui/Page"));

export function AppRouter() {
  return (
    <HashRouter>
      <Suspense fallback={<PageSkeleton />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/index.html" element={<Navigate to="/" replace />} />
          <Route path="/bookmarks" element={<BookmarksPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </HashRouter>
  );
}
