import React from 'react';
import { createRoot } from 'react-dom/client';
import { ReviewShell } from './review-shell';
import { FilingListPage } from './pages/filing-list';
import { FilingReceiptsPage } from './pages/filing-receipts';
import { ContractorsPage } from './pages/contractors';
import { RectifyPage } from './pages/rectify';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ReviewShell
      roles={['区县审核员', '街镇巡查员']}
      renderPage={(ctx) => {
        if (ctx.activeRoute.route === '#/filing/receipts') {
          return <FilingReceiptsPage ctx={ctx} />;
        }
        if (ctx.activeRoute.route === '#/filing/contractors') {
          return <ContractorsPage ctx={ctx} />;
        }
        if (ctx.activeRoute.route === '#/filing/rectify') {
          return <RectifyPage ctx={ctx} />;
        }
        return <FilingListPage ctx={ctx} />;
      }}
    />
  );
}
