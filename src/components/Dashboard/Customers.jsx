import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowUpRight, FiRefreshCw, FiSearch, FiUsers } from 'react-icons/fi';
import { supabase } from '../../utils/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import toast from 'react-hot-toast';
import './Customers.css';

const PAGE_SIZE = 1000;

const formatDate = (date) => {
  if (!date) return '—';
  const parsedDate = new Date(date);
  return Number.isNaN(parsedDate.getTime())
    ? '—'
    : parsedDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatMoney = (amount, currency) => {
  const value = Number(amount);
  if (!Number.isFinite(value)) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency || ''} ${value.toLocaleString()}`.trim();
  }
};

const getInitials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || '?';

const Customers = () => {
  const { user } = useAuth();
  const [vendors, setVendors] = useState([]);
  const [invoiceCount, setInvoiceCount] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!user?.id) {
      setVendors([]);
      setInvoiceCount(0);
      setLoading(false);
      return undefined;
    }

    let active = true;
    const fetchVendors = async () => {
      setLoading(true);
      try {
        const data = [];
        for (let offset = 0; ; offset += PAGE_SIZE) {
          const { data: page, error: queryError } = await supabase
            .from('invoices')
            .select('id, amount, currency, purchase_date, vendor:vendors(id, name)')
            .eq('user_id', user.id)
            .order('purchase_date', { ascending: false })
            .range(offset, offset + PAGE_SIZE - 1);
          if (queryError) throw queryError;
          data.push(...(page || []));
          if (!page || page.length < PAGE_SIZE) break;
        }
        if (!active) return;

        const byVendor = new Map();
        data.forEach((invoice) => {
          const name = invoice.vendor?.name?.trim();
          if (!name) return;
          const key = invoice.vendor?.id || name.toLocaleLowerCase();
          const current = byVendor.get(key) || {
            id: key,
            name,
            invoiceCount: 0,
            latestPurchase: null,
            totals: new Map(),
          };
          current.invoiceCount += 1;
          if (invoice.purchase_date && (!current.latestPurchase || invoice.purchase_date > current.latestPurchase)) {
            current.latestPurchase = invoice.purchase_date;
          }
          const currency = String(invoice.currency || 'INR').toUpperCase();
          const amount = Number(invoice.amount);
          if (Number.isFinite(amount)) current.totals.set(currency, (current.totals.get(currency) || 0) + amount);
          byVendor.set(key, current);
        });

        setVendors(Array.from(byVendor.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })));
        setInvoiceCount(data.length);
        setError(false);
      } catch (fetchError) {
        console.error('Error loading vendor directory:', fetchError);
        if (active) {
          setError(true);
          toast.error('Failed to load vendors');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchVendors();
    return () => { active = false; };
  }, [user?.id, refreshKey]);

  const filteredVendors = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return query ? vendors.filter((vendor) => vendor.name.toLocaleLowerCase().includes(query)) : vendors;
  }, [vendors, search]);

  return (
    <div className="customers-page">
      <header className="customers-page-header">
        <div>
          <span className="customers-eyebrow">YOUR PURCHASE HISTORY</span>
          <h1>Vendors</h1>
          <p>See who you buy from and how often they appear in your invoices.</p>
        </div>
        <Link className="customers-create-link" to="/dashboard/invoices">
          Go to invoices <FiArrowUpRight aria-hidden="true" />
        </Link>
      </header>

      <section className="customers-stats" aria-label="Vendor summary">
        <article className="customers-stat-card">
          <span className="customers-stat-icon"><FiUsers aria-hidden="true" /></span>
          <div><span className="customers-stat-value">{loading ? '—' : vendors.length}</span><span className="customers-stat-label">Unique vendors</span></div>
        </article>
        <article className="customers-stat-card">
          <span className="customers-stat-icon invoices"><FiArrowUpRight aria-hidden="true" /></span>
          <div><span className="customers-stat-value">{loading ? '—' : invoiceCount}</span><span className="customers-stat-label">Your invoices</span></div>
        </article>
        <article className="customers-stat-card">
          <span className="customers-stat-icon repeat"><FiUsers aria-hidden="true" /></span>
          <div><span className="customers-stat-value customers-private-value">Private</span><span className="customers-stat-label">Only you can see this list</span></div>
        </article>
      </section>

      <section className="customers-list-section">
        <div className="customers-list-heading">
          <div>
            <h2>Your vendors</h2>
            <p>{loading ? 'Loading vendors…' : `${filteredVendors.length} ${filteredVendors.length === 1 ? 'vendor' : 'vendors'}`}</p>
          </div>
          <label className="customers-search">
            <FiSearch aria-hidden="true" />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search vendors" aria-label="Search vendors" />
          </label>
        </div>

        <p className="customers-privacy-note">Vendor information is summarized from your invoices and is never shared with other accounts.</p>

        {error ? (
          <div className="customers-empty-state">
            <span className="customers-empty-icon"><FiRefreshCw aria-hidden="true" /></span>
            <h3>We couldn’t load your vendors</h3>
            <p>Check your connection and try again.</p>
            <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>Try again</button>
          </div>
        ) : loading ? (
          <div className="customers-loading" aria-label="Loading vendors"><span /><span /><span /></div>
        ) : filteredVendors.length ? (
          <div className="customers-table-wrap">
            <table className="customers-table">
              <thead><tr><th scope="col">Vendor</th><th scope="col">Invoices</th><th scope="col">Latest purchase</th><th scope="col">Recorded totals</th></tr></thead>
              <tbody>
                {filteredVendors.map((vendor, index) => (
                  <tr key={vendor.id}>
                    <td data-label="Vendor"><div className="customer-name-cell"><span className={`customer-avatar customer-avatar-${index % 6}`}>{getInitials(vendor.name)}</span><span className="customer-name">{vendor.name}</span></div></td>
                    <td data-label="Invoices"><span className="customer-invoice-count">{vendor.invoiceCount}</span></td>
                    <td data-label="Latest purchase"><span className="customer-joined-date">{formatDate(vendor.latestPurchase)}</span></td>
                    <td data-label="Recorded totals"><span className="customer-invoice-count">{Array.from(vendor.totals.entries()).map(([currency, total]) => formatMoney(total, currency)).join(' · ') || '—'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="customers-empty-state">
            <span className="customers-empty-icon"><FiUsers aria-hidden="true" /></span>
            <h3>{search ? 'No matching vendors' : 'No vendors yet'}</h3>
            <p>{search ? 'Try another name or clear your search.' : 'Add an invoice with a vendor name and it will appear here.'}</p>
            {!search && <Link to="/dashboard/invoices">Add an invoice <FiArrowUpRight aria-hidden="true" /></Link>}
          </div>
        )}
      </section>
    </div>
  );
};

export default Customers;
