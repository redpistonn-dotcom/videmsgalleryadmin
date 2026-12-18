import { createBrowserRouter } from 'react-router-dom'
import { RequireAuth, RequireAuthBare } from './layout/Shell.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Orders from './pages/Orders.jsx'
import OrderDetail from './pages/OrderDetail.jsx'
import Products from './pages/Products.jsx'
import ProductEdit from './pages/ProductEdit.jsx'
import Categories from './pages/Categories.jsx'
import Combos from './pages/Combos.jsx'
import ComboEdit from './pages/ComboEdit.jsx'
import Inventory from './pages/Inventory.jsx'
import Coupons from './pages/Coupons.jsx'
import Delivery from './pages/Delivery.jsx'
import Settings from './pages/Settings.jsx'
import Analytics from './pages/Analytics.jsx'
import Import from './pages/Import.jsx'
import Account from './pages/Account.jsx'
import AbandonedCarts from './pages/AbandonedCarts.jsx'
import Customers from './pages/Customers.jsx'
import CustomerDetail from './pages/CustomerDetail.jsx'
import Reviews from './pages/Reviews.jsx'
import Newsletter from './pages/Newsletter.jsx'
import Invoice from './pages/Invoice.jsx'
import NotFound from './pages/NotFound.jsx'

// Served under /admin/ (vite `base`); BASE_URL is '/admin/' in dev and build, so routes stay '/orders', '/settings', ...
const basename = String(import.meta.env.BASE_URL || '/').replace(/\/+$/, '') || undefined

export const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  { element: <RequireAuthBare />, children: [{ path: 'orders/:id/invoice', element: <Invoice /> }] },
  {
    element: <RequireAuth />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'orders', element: <Orders /> },
      { path: 'orders/:id', element: <OrderDetail /> },
      { path: 'abandoned-carts', element: <AbandonedCarts /> },
      { path: 'customers', element: <Customers /> },
      { path: 'customers/:id', element: <CustomerDetail /> },
      { path: 'reviews', element: <Reviews /> },
      { path: 'newsletter', element: <Newsletter /> },
      { path: 'products', element: <Products /> },
      { path: 'products/new', element: <ProductEdit /> },
      { path: 'products/:id', element: <ProductEdit /> },
      { path: 'categories', element: <Categories /> },
      { path: 'combos', element: <Combos /> },
      { path: 'combos/new', element: <ComboEdit /> },
      { path: 'combos/:id', element: <ComboEdit /> },
      { path: 'inventory', element: <Inventory /> },
      { path: 'coupons', element: <Coupons /> },
      { path: 'delivery', element: <Delivery /> },
      { path: 'settings', element: <Settings /> },
      { path: 'analytics', element: <Analytics /> },
      { path: 'import', element: <Import /> },
      { path: 'account', element: <Account /> },
      { path: '*', element: <NotFound /> },
    ],
  },
], { basename })
