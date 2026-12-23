import { Link } from 'react-router-dom';
import BalanceCard from '../components/BalanceCard.jsx';

const MENU = [
  { to: '/new', title: 'New packing list', text: 'Start from the Shopify order numbers', roles: ['manager'] },
  { to: '/build', title: 'Build pallets', text: 'Pallets or loose cartons, with products and photos', roles: ['assistant', 'manager'] },
  { to: '/check', title: 'Check pallets', text: 'Confirm every line before it ships', roles: ['checker', 'manager'] },
  { to: '/final', title: 'Review', text: 'Compare with Shopify, sign, print and send', roles: ['manager'] },
  { to: '/dispatch', title: 'Final review', text: 'Two photos once it is wrapped and labelled, then sign', roles: ['checker', 'manager'] },
  { to: '/history', title: 'History', text: 'Every finished packing list, with photos', roles: ['manager', 'checker', 'assistant'] },
  { to: '/settings', title: 'Settings', text: 'People, PINs and roles', roles: ['admin'] },
];

export default function Home({ user }) {
  const items = MENU.filter((m) => user.role === 'admin' || m.roles.includes(user.role));
  return (
    <main className="page">
      <h1>Good to see you, {user.name}</h1>
      {(user.role === 'manager' || user.role === 'admin') && <BalanceCard />}
      <nav className="menu">
        {items.map((m) => (
          <Link key={m.to} to={m.to} className="menu-item">
            <span className="menu-title">{m.title}</span>
            <span className="menu-text">{m.text}</span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
