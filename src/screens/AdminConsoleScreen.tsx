import React, { useMemo, useState } from 'react';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import { useVoltPak } from '../context/VoltPakContext';
import {
  AdminUserSummary,
  BuyerLead,
  ChargingStation,
  ConnectorType,
  StationListingStatus,
} from '../types/voltpak';

type AdminTab = 'overview' | 'stations' | 'users' | 'marketplace' | 'operations';
type StationFilter = 'all' | StationListingStatus;
type UserFilter = 'all' | 'driver' | 'vendor' | 'plus' | 'admin';
type DashboardHorizon = 'hour' | 'day' | 'month' | 'year' | 'all';
type StationSortKey = 'revenue' | 'charges' | 'energy';
type ChartMetricKey = 'charges' | 'revenue' | 'energy';

const HORIZON_LABELS: Record<DashboardHorizon, string> = {
  hour: 'Last Hour',
  day: 'Today (24h)',
  month: 'This Month',
  year: 'This Year',
  all: 'All Time',
};

export function AdminConsoleScreen() {
  const {
    driver,
    isAdmin,
    isUnverifiedMasterEmail,
    navigate,
    signInWithGoogle,
    signOutDriver,
    allStations,
    stations,
    marketplaceItems,
    buyerLeads,
    stationPayouts,
    hostAccounts,
    adminUsers,
    adminHostApplications,
    adminSetStationListingStatus,
    adminUpdateStation,
    adminDeleteStation,
    adminUpdateUser,
    adminToggleAdminGrant,
    addHostedStation,
    updateSellerProduct,
    deleteSellerProduct,
    updateLeadStatus,
    deleteLead,
  } = useVoltPak();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [horizon, setHorizon] = useState<DashboardHorizon>('all');
  const [stationSort, setStationSort] = useState<StationSortKey>('revenue');
  const [chartMetric, setChartMetric] = useState<ChartMetricKey>('charges');
  const [stationSearch, setStationSearch] = useState('');
  const [stationFilter, setStationFilter] = useState<StationFilter>('all');
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [marketSearch, setMarketSearch] = useState('');

  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteStationId, setConfirmDeleteStationId] = useState<string | null>(null);
  const [confirmDeleteMarketId, setConfirmDeleteMarketId] = useState<string | null>(null);

  // Station inline edit modal state
  const [editingStation, setEditingStation] = useState<ChargingStation | null>(null);
  const [editStName, setEditStName] = useState('');
  const [editStAddress, setEditStAddress] = useState('');
  const [editStCity, setEditStCity] = useState<ChargingStation['city']>('Lahore');
  const [editStRate, setEditStRate] = useState<number>(100);
  const [editStKw, setEditStKw] = useState<number>(120);
  const [editStBackup, setEditStBackup] = useState<boolean>(true);
  const [editStSolar, setEditStSolar] = useState<number>(60);

  // Quick-add verified station form state
  const [showAddStation, setShowAddStation] = useState(false);
  const [newStName, setNewStName] = useState('');
  const [newStCity, setNewStCity] = useState<ChargingStation['city']>('Lahore');
  const [newStAddress, setNewStAddress] = useState('');
  const [newStKw, setNewStKw] = useState<number>(120);
  const [newStBays, setNewStBays] = useState<number>(4);
  const [newStRate, setNewStRate] = useState<number>(102);
  const [newStBackup, setNewStBackup] = useState<boolean>(true);

  // Wallet adjustment state
  const [editingWalletUid, setEditingWalletUid] = useState<string | null>(null);
  const [walletDraft, setWalletDraft] = useState<string>('0');

  const pendingStations = useMemo(
    () => allStations.filter((s) => s.listingStatus === 'pending' || s.pendingReview),
    [allStations]
  );
  const delistedStations = useMemo(
    () => allStations.filter((s) => s.listingStatus === 'delisted'),
    [allStations]
  );

  const filteredStations = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    return allStations.filter((st) => {
      const status: StationListingStatus = st.listingStatus ?? (st.pendingReview ? 'pending' : 'approved');
      if (stationFilter !== 'all' && status !== stationFilter) return false;
      if (q) {
        const hay = `${st.name} ${st.address} ${st.city} ${st.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allStations, stationSearch, stationFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return adminUsers.filter((u) => {
      if (userFilter === 'driver' && u.accountType !== 'driver') return false;
      if (userFilter === 'vendor' && u.accountType !== 'vendor') return false;
      if (userFilter === 'plus' && u.membershipTier !== 'plus') return false;
      if (userFilter === 'admin' && !u.hasAdminGrant) return false;
      if (q) {
        const hay = `${u.name} ${u.email} ${u.phone} ${u.homeCity}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [adminUsers, userSearch, userFilter]);

  const filteredMarketplace = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    if (!q) return marketplaceItems;
    return marketplaceItems.filter((item) =>
      `${item.title} ${item.partner} ${item.badge}`.toLowerCase().includes(q)
    );
  }, [marketplaceItems, marketSearch]);

  const totalPayoutVolume = useMemo(
    () => stationPayouts.reduce((sum, p) => sum + p.amountPkr, 0),
    [stationPayouts]
  );
  const plusMembersCount = useMemo(
    () => adminUsers.filter((u) => u.membershipTier === 'plus').length,
    [adminUsers]
  );

  // Overall Dashboard analytics across time horizons, stations, vehicles, and records
  const dashboardAnalytics = useMemo(() => {
    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const curYear = nowDate.getFullYear();
    const curMonth = nowDate.getMonth();

    const inHorizon = (ts: number | undefined, h: DashboardHorizon, fallbackRecent = false): boolean => {
      if (h === 'all') return true;
      const effectiveTs = ts ?? (fallbackRecent ? nowMs : 0);
      if (!effectiveTs) return false;
      if (h === 'hour') return effectiveTs >= nowMs - 3_600_000;
      if (h === 'day') return effectiveTs >= nowMs - 86_400_000;
      const d = new Date(effectiveTs);
      if (h === 'month') return d.getFullYear() === curYear && d.getMonth() === curMonth;
      if (h === 'year') return d.getFullYear() === curYear;
      return true;
    };

    const summarizePayouts = (h: DashboardHorizon) => {
      let vehiclesCharged = 0;
      let holdFeesCount = 0;
      let energyKwh = 0;
      let chargingRevPkr = 0;
      let holdRevPkr = 0;
      for (const p of stationPayouts) {
        if (!inHorizon(p.createdAtMs, h, p.settledAt === 'Just now')) continue;
        if (p.paymentType === 'charging_session') {
          vehiclesCharged += 1;
          energyKwh += p.energyKwh;
          chargingRevPkr += p.amountPkr;
        } else {
          holdFeesCount += 1;
          holdRevPkr += p.amountPkr;
        }
      }
      return {
        vehiclesCharged,
        holdFeesCount,
        energyKwh: Math.round(energyKwh * 10) / 10,
        chargingRevPkr,
        holdRevPkr,
        totalRevPkr: chargingRevPkr + holdRevPkr,
      };
    };

    const periodSummaries = {
      hour: summarizePayouts('hour'),
      day: summarizePayouts('day'),
      month: summarizePayouts('month'),
      year: summarizePayouts('year'),
      all: summarizePayouts('all'),
    };

    const activePayouts = stationPayouts.filter((p) =>
      inHorizon(p.createdAtMs, horizon, p.settledAt === 'Just now')
    );
    const activeSummary = periodSummaries[horizon];

    // Live bay telemetry across all stations
    let totalBays = 0;
    let availableBays = 0;
    let chargingNowBays = 0;
    let heldNowBays = 0;
    let solarBackedStations = 0;
    let tariffSum = 0;

    for (const st of allStations) {
      if (st.backup) solarBackedStations += 1;
      tariffSum += st.ratePkr;
      for (const port of st.ports) {
        totalBays += 1;
        if (port.status === 'available') availableBays += 1;
        else if (port.status === 'occupied') chargingNowBays += 1;
        else if (port.status === 'held') heldNowBays += 1;
      }
    }

    // Per-station performance & revenue leaderboard
    const stationStatsMap = new Map<
      string,
      {
        charges: number;
        holds: number;
        energyKwh: number;
        chargingRevPkr: number;
        holdRevPkr: number;
      }
    >();

    for (const p of activePayouts) {
      const prev = stationStatsMap.get(p.stationId) ?? {
        charges: 0,
        holds: 0,
        energyKwh: 0,
        chargingRevPkr: 0,
        holdRevPkr: 0,
      };
      if (p.paymentType === 'charging_session') {
        prev.charges += 1;
        prev.energyKwh += p.energyKwh;
        prev.chargingRevPkr += p.amountPkr;
      } else {
        prev.holds += 1;
        prev.holdRevPkr += p.amountPkr;
      }
      stationStatsMap.set(p.stationId, prev);
    }

    const rawStationRows = allStations.map((st) => {
      const stats = stationStatsMap.get(st.id) ?? {
        charges: 0,
        holds: 0,
        energyKwh: 0,
        chargingRevPkr: 0,
        holdRevPkr: 0,
      };
      const payoutRev = stats.chargingRevPkr + stats.holdRevPkr;
      // Include cumulative station totalEarnedPkr in All-Time view if station doc predates payouts
      const legacyDeltaRev =
        horizon === 'all' && (st.totalEarnedPkr ?? 0) > payoutRev
          ? (st.totalEarnedPkr ?? 0) - payoutRev
          : 0;
      const totalRevPkr = payoutRev + legacyDeltaRev;
      const busyBays = st.ports.filter((pt) => pt.status !== 'available').length;
      const status: StationListingStatus =
        st.listingStatus ?? (st.pendingReview ? 'pending' : st.verified ? 'approved' : 'pending');

      return {
        station: st,
        status,
        charges: stats.charges,
        holds: stats.holds,
        totalActivityCount: stats.charges + stats.holds,
        energyKwh: Math.round(stats.energyKwh * 10) / 10,
        chargingRevPkr: stats.chargingRevPkr + legacyDeltaRev,
        holdRevPkr: stats.holdRevPkr,
        totalRevPkr,
        busyBays,
        totalBays: st.ports.length,
      };
    });

    const totalLeaderboardRevenue = rawStationRows.reduce((s, r) => s + r.totalRevPkr, 0);
    const stationLeaderboard = rawStationRows
      .map((r) => ({
        ...r,
        revenueSharePct:
          totalLeaderboardRevenue > 0 ? Math.round((r.totalRevPkr / totalLeaderboardRevenue) * 100) : 0,
      }))
      .sort((a, b) => {
        if (stationSort === 'charges') {
          if (b.charges !== a.charges) return b.charges - a.charges;
          return b.totalRevPkr - a.totalRevPkr;
        }
        if (stationSort === 'energy') {
          if (b.energyKwh !== a.energyKwh) return b.energyKwh - a.energyKwh;
          return b.totalRevPkr - a.totalRevPkr;
        }
        if (b.totalRevPkr !== a.totalRevPkr) return b.totalRevPkr - a.totalRevPkr;
        return b.charges - a.charges;
      });

    const mostUsedStation =
      [...stationLeaderboard].sort((a, b) => b.charges - a.charges || b.busyBays - a.busyBays)[0] ?? null;
    const topRevenueStation =
      [...stationLeaderboard].sort((a, b) => b.totalRevPkr - a.totalRevPkr)[0] ?? null;

    // Time-series activity buckets matching selected horizon
    type ActivityBucket = { label: string; charges: number; revenue: number; energy: number };
    const buckets: ActivityBucket[] = [];

    if (horizon === 'hour') {
      for (let i = 5; i >= 0; i -= 1) {
        const start = nowMs - (i + 1) * 600_000;
        const end = nowMs - i * 600_000;
        buckets.push({
          label: i === 0 ? 'Last 10m' : `-${(i + 1) * 10}m`,
          charges: 0,
          revenue: 0,
          energy: 0,
        });
        for (const p of activePayouts) {
          const ts = p.createdAtMs ?? (p.settledAt === 'Just now' ? nowMs : 0);
          if (ts >= start && (i === 0 ? ts <= end : ts < end)) {
            const b = buckets[buckets.length - 1];
            if (p.paymentType === 'charging_session') {
              b.charges += 1;
              b.energy += p.energyKwh;
            }
            b.revenue += p.amountPkr;
          }
        }
      }
    } else if (horizon === 'day') {
      for (let i = 7; i >= 0; i -= 1) {
        const start = nowMs - (i + 1) * 10_800_000;
        const end = nowMs - i * 10_800_000;
        const endHour = new Date(end).getHours();
        buckets.push({
          label: `${String(endHour).padStart(2, '0')}:00`,
          charges: 0,
          revenue: 0,
          energy: 0,
        });
        for (const p of activePayouts) {
          const ts = p.createdAtMs ?? (p.settledAt === 'Just now' ? nowMs : 0);
          if (ts >= start && (i === 0 ? ts <= end : ts < end)) {
            const b = buckets[buckets.length - 1];
            if (p.paymentType === 'charging_session') {
              b.charges += 1;
              b.energy += p.energyKwh;
            }
            b.revenue += p.amountPkr;
          }
        }
      }
    } else if (horizon === 'month') {
      const daysInMonth = new Date(curYear, curMonth + 1, 0).getDate();
      // Group into clean 6-day / 5-day spans or show recent/active week spans across the month
      const spanSize = Math.ceil(daysInMonth / 6);
      for (let startDay = 1; startDay <= daysInMonth; startDay += spanSize) {
        const endDay = Math.min(daysInMonth, startDay + spanSize - 1);
        buckets.push({
          label: startDay === endDay ? `Day ${startDay}` : `${startDay}–${endDay}`,
          charges: 0,
          revenue: 0,
          energy: 0,
        });
        for (const p of activePayouts) {
          const ts = p.createdAtMs ?? (p.settledAt === 'Just now' ? nowMs : 0);
          const day = new Date(ts).getDate();
          if (day >= startDay && day <= endDay) {
            const b = buckets[buckets.length - 1];
            if (p.paymentType === 'charging_session') {
              b.charges += 1;
              b.energy += p.energyKwh;
            }
            b.revenue += p.amountPkr;
          }
        }
      }
    } else if (horizon === 'year') {
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      for (let m = 0; m < 12; m += 1) {
        buckets.push({ label: monthNames[m], charges: 0, revenue: 0, energy: 0 });
      }
      for (const p of activePayouts) {
        const ts = p.createdAtMs ?? (p.settledAt === 'Just now' ? nowMs : 0);
        const m = new Date(ts).getMonth();
        const b = buckets[m];
        if (b) {
          if (p.paymentType === 'charging_session') {
            b.charges += 1;
            b.energy += p.energyKwh;
          }
          b.revenue += p.amountPkr;
        }
      }
    } else {
      // All Time: group by year across available timestamps (defaulting to recent 4 years window if single year)
      const yearsSet = new Set<number>([curYear - 1, curYear]);
      for (const p of activePayouts) {
        if (p.createdAtMs) yearsSet.add(new Date(p.createdAtMs).getFullYear());
      }
      const sortedYears = Array.from(yearsSet).sort((a, b) => a - b).slice(-6);
      for (const yr of sortedYears) {
        buckets.push({ label: String(yr), charges: 0, revenue: 0, energy: 0 });
      }
      for (const p of activePayouts) {
        const yr = p.createdAtMs ? new Date(p.createdAtMs).getFullYear() : curYear;
        const idx = sortedYears.indexOf(yr);
        const b = idx >= 0 ? buckets[idx] : undefined;
        if (b) {
          if (p.paymentType === 'charging_session') {
            b.charges += 1;
            b.energy += p.energyKwh;
          }
          b.revenue += p.amountPkr;
        }
      }
    }

    const maxBucketValue = Math.max(
      1,
      ...buckets.map((b) =>
        chartMetric === 'charges' ? b.charges : chartMetric === 'revenue' ? b.revenue : b.energy
      )
    );

    // Settlement channel distribution for selected horizon
    const channels = (['Raast', 'IBAN', 'JazzCash', 'Easypaisa'] as const).map((method) => {
      const matching = activePayouts.filter((p) => p.payoutMethod === method);
      const volumePkr = matching.reduce((s, p) => s + p.amountPkr, 0);
      return {
        method,
        count: matching.length,
        volumePkr,
        pct: activeSummary.totalRevPkr > 0 ? Math.round((volumePkr / activeSummary.totalRevPkr) * 100) : 0,
      };
    });

    // User & EV Fleet aggregation
    let driverUsers = 0;
    let vendorUsers = 0;
    let totalWalletFloatPkr = 0;
    let userHistoricalSessions = 0;
    let userHistoricalKwh = 0;
    let newUsersInHorizon = 0;
    const evModelCounts = new Map<string, { count: number; sessions: number; kwh: number }>();

    for (const u of adminUsers) {
      if (u.accountType === 'vendor') vendorUsers += 1;
      else driverUsers += 1;
      totalWalletFloatPkr += u.walletBalancePkr;
      userHistoricalSessions += u.totalSessions;
      userHistoricalKwh += u.energyChargedKwh;
      if (inHorizon(u.createdAtMs, horizon, false)) newUsersInHorizon += 1;

      const model = u.primaryVehicle || 'BYD Atto 3 (GB/T)';
      const prev = evModelCounts.get(model) ?? { count: 0, sessions: 0, kwh: 0 };
      prev.count += 1;
      prev.sessions += u.totalSessions;
      prev.kwh += u.energyChargedKwh;
      evModelCounts.set(model, prev);
    }

    const topVehicles = Array.from(evModelCounts.entries())
      .map(([model, stats]) => ({
        model,
        drivers: stats.count,
        sessions: stats.sessions,
        kwh: Math.round(stats.kwh * 10) / 10,
      }))
      .sort((a, b) => b.sessions - a.sessions || b.drivers - a.drivers)
      .slice(0, 6);

    const activeMarketplace = marketplaceItems.filter((i) => i.status === 'Active').length;
    const pausedMarketplace = marketplaceItems.length - activeMarketplace;
    const leadsInHorizon = buyerLeads.filter((l) =>
      inHorizon(l.createdAtMs, horizon, l.createdAt === 'Just now')
    ).length;
    const newLeads = buyerLeads.filter((l) => l.status === 'New').length;
    const contactedLeads = buyerLeads.filter((l) => l.status === 'Contacted').length;
    const closedLeads = buyerLeads.filter((l) => l.status === 'Closed').length;

    return {
      periodSummaries,
      activeSummary,
      activePayouts,
      totalBays,
      availableBays,
      chargingNowBays,
      heldNowBays,
      solarBackedStations,
      avgTariffPkr: allStations.length > 0 ? Math.round(tariffSum / allStations.length) : 0,
      stationLeaderboard,
      totalLeaderboardRevenue,
      mostUsedStation,
      topRevenueStation,
      buckets,
      maxBucketValue,
      channels,
      driverUsers,
      vendorUsers,
      totalWalletFloatPkr,
      userHistoricalSessions,
      userHistoricalKwh: Math.round(userHistoricalKwh * 10) / 10,
      newUsersInHorizon,
      topVehicles,
      activeMarketplace,
      pausedMarketplace,
      leadsInHorizon,
      newLeads,
      contactedLeads,
      closedLeads,
    };
  }, [allStations, stationPayouts, adminUsers, marketplaceItems, buyerLeads, horizon, stationSort, chartMetric]);

  const handleExportDashboardCsv = () => {
    const header = [
      'Station ID',
      'Station Name',
      'City',
      'Status',
      'Live Busy Bays',
      'Total Bays',
      'Vehicles Charged',
      'Paid Holds',
      'Energy (kWh)',
      'Charging Revenue (PKR)',
      'Hold Revenue (PKR)',
      'Total Revenue (PKR)',
      'Revenue Share (%)',
      'Payout Channel',
    ];
    const escapeCell = (val: string | number) => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };
    const rows = dashboardAnalytics.stationLeaderboard.map((row) => [
      row.station.id,
      row.station.name,
      row.station.city,
      row.status,
      row.busyBays,
      row.totalBays,
      row.charges,
      row.holds,
      row.energyKwh,
      row.chargingRevPkr,
      row.holdRevPkr,
      row.totalRevPkr,
      row.revenueSharePct,
      row.station.payoutMethod ?? 'Raast',
    ]);
    const csv = [header.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `voltra-admin-records-${horizon}-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setActionNotice(`Exported ${rows.length} station records (${HORIZON_LABELS[horizon]}) to CSV.`);
  };

  const runAction = async (id: string, fn: () => Promise<{ success: boolean; error?: string }>, okMessage: string) => {
    setActionError(null);
    setActionNotice(null);
    setBusyId(id);
    const res = await fn();
    setBusyId(null);
    if (!res.success) {
      setActionError(res.error ?? 'Operation failed.');
      return false;
    }
    setActionNotice(okMessage);
    return true;
  };

  const openEditStation = (st: ChargingStation) => {
    setEditingStation(st);
    setEditStName(st.name);
    setEditStAddress(st.address);
    setEditStCity(st.city);
    setEditStRate(st.ratePkr);
    setEditStKw(st.maxKw);
    setEditStBackup(st.backup);
    setEditStSolar(st.solarPct);
    setActionError(null);
  };

  const handleSaveStationEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStation) return;
    const ok = await runAction(
      editingStation.id,
      () =>
        adminUpdateStation(editingStation.id, {
          name: editStName,
          address: editStAddress,
          city: editStCity,
          ratePkr: editStRate,
          maxKw: editStKw,
          backup: editStBackup,
          solarPct: editStSolar,
        }),
      `Updated "${editStName.trim()}" specifications.`
    );
    if (ok) setEditingStation(null);
  };

  const handleCreateVerifiedStation = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionNotice(null);
    setBusyId('create-station');
    const connectors: ConnectorType[] = ['GB/T', 'CCS2'];
    const res = await addHostedStation({
      name: newStName,
      city: newStCity,
      address: newStAddress,
      connectors,
      kw: newStKw,
      bays: newStBays,
      ratePkr: newStRate,
      backup: newStBackup,
      hostName: driver.name || 'Voltra Master Admin',
      phone: driver.phone || '+92 300 0000000',
      payoutMethod: 'Raast',
      accountTitle: 'Voltra Network Operations',
      accountNumber: '+92 300 0000000',
    });
    setBusyId(null);
    if (res.error || !res.station) {
      setActionError(res.error ?? 'Could not create station.');
      return;
    }
    setActionNotice(`Approved & published "${res.station.name}" directly to live map.`);
    setNewStName('');
    setNewStAddress('');
    setShowAddStation(false);
  };

  const handleSaveWallet = async (user: AdminUserSummary) => {
    const parsed = Number(walletDraft);
    const ok = await runAction(
      `wallet-${user.uid}`,
      () => adminUpdateUser(user.uid, { walletBalancePkr: parsed }),
      `Updated wallet balance for ${user.name}.`
    );
    if (ok) setEditingWalletUid(null);
  };

  // Access Gate for non-admins or unverified master account
  if (!isAdmin) {
    return (
      <div className="min-h-screen flex flex-col bg-light-background dark:bg-slate-950">
        <header className="bg-light-surface dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-page-margin h-16 flex items-center justify-between gap-4">
            <VoltPakLogo />
            <div className="flex items-center gap-3">
              <ThemeToggleButton />
              <button
                type="button"
                onClick={() => navigate('locator')}
                className="px-4 py-2 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-label text-label-md whitespace-nowrap cursor-pointer"
              >
                Back to Locator
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-8 flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <MaterialIcon name="admin_panel_settings" className="text-[28px] text-light-primary dark:text-dark-primary" />
              <h1 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                Master Administrator Console
              </h1>
            </div>

            {isUnverifiedMasterEmail ? (
              <div className="flex flex-col gap-4">
                <p className="font-body text-body-md text-slate-700 dark:text-slate-300">
                  You are signed in with the Master Administrator email ({driver.email}), but email verification
                  is required by Firestore security rules before administrative actions are unlocked.
                </p>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg cursor-pointer"
                >
                  Verify via Google Sign-In
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <p className="font-body text-body-md text-slate-600 dark:text-slate-400">
                  This control console is restricted to authorized Voltra Master Administrators to approve or
                  delist charging stations, manage drivers and vendors, and oversee marketplace operations.
                </p>
                <p className="font-body text-body-sm text-slate-500 dark:text-slate-400">
                  Signed in as: <strong className="text-slate-900 dark:text-slate-100">{driver.email}</strong>
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('locator')}
                    className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md cursor-pointer"
                  >
                    Return to Locator
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOutDriver()}
                    className="px-5 py-2.5 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-label text-label-md cursor-pointer"
                  >
                    Sign Out &amp; Switch Account
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: string; count?: number }> = [
    { id: 'overview', label: 'Overview & Approvals', icon: 'dashboard', count: pendingStations.length },
    { id: 'stations', label: 'Charging Stations', icon: 'ev_station', count: allStations.length },
    { id: 'users', label: 'Users & Memberships', icon: 'group', count: adminUsers.length },
    { id: 'marketplace', label: 'Marketplace Control', icon: 'storefront', count: marketplaceItems.length },
    { id: 'operations', label: 'Applications & Ledger', icon: 'receipt_long', count: adminHostApplications.length + buyerLeads.length },
  ];

  const activeNavTitle = navItems.find((n) => n.id === activeTab)?.label ?? 'Overview';

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Breadcrumb Bar */}
      <header className="sticky top-0 z-30 bg-light-surface dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="px-page-margin h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-4 min-w-0">
            <VoltPakLogo size="sm" />
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 hidden sm:inline">
              /
            </span>
            <span className="font-label text-label-md text-slate-600 dark:text-slate-300 truncate hidden sm:inline">
              Master Admin Console / {activeNavTitle}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('locator')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 font-label text-label-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="map" className="text-[16px]" />
              <span>Driver App</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('stations');
                setShowAddStation(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="add" className="text-[16px]" />
              <span>Add Station</span>
            </button>
            <ThemeToggleButton />
          </div>
        </div>
      </header>

      {/* Workspace Layout: Sidebar + Main */}
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Sidebar Navigation */}
        <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-4 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-1.5">
            <p className="px-3 py-1 font-label text-label-sm text-slate-500 dark:text-slate-400">
              Platform Governance
            </p>
            <nav aria-label="Master admin sections" className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded text-left transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary border border-emerald-border dark:border-emerald-800'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MaterialIcon name={item.icon} className="text-[18px]" />
                      <span className="font-label text-label-md">{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="font-mono text-label-sm tabular-nums text-slate-600 dark:text-slate-400">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden lg:flex flex-col gap-3 pt-4 border-t border-slate-200 dark:border-slate-800 px-2">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                Master Administrator
              </span>
              <span className="font-title text-body-sm text-slate-900 dark:text-slate-100 truncate">
                {driver.name}
              </span>
              <span className="font-mono text-label-sm text-slate-500 dark:text-slate-400 truncate">
                {driver.email}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void signOutDriver()}
              className="w-full py-2 px-3 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 font-label text-label-md cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 p-page-margin lg:p-8 flex flex-col gap-6 max-w-6xl w-full">
          {/* Global Feedback Banners */}
          {actionNotice && (
            <div
              role="status"
              className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 px-4 py-3 flex items-center justify-between gap-4"
            >
              <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                {actionNotice}
              </span>
              <button
                type="button"
                onClick={() => setActionNotice(null)}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label="Dismiss message"
              >
                <MaterialIcon name="close" className="text-[18px]" />
              </button>
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 px-4 py-3 flex items-center justify-between gap-4"
            >
              <span className="font-body text-body-sm text-light-on-error-container dark:text-red-200">
                {actionError}
              </span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="text-light-on-error-container dark:text-red-200 cursor-pointer"
                aria-label="Dismiss error"
              >
                <MaterialIcon name="close" className="text-[18px]" />
              </button>
            </div>
          )}

          {/* TAB 1: OVERALL MASTER DASHBOARD & APPROVAL QUEUE */}
          {activeTab === 'overview' && (
            <div className="flex flex-col gap-6">
              {/* Dashboard Header + Time Horizon Switch + CSV Export */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h1 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                    Master Operations &amp; Revenue Dashboard
                  </h1>
                  <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                    Real-time vehicles charged by hour, day, month &amp; year, top stations, revenue ledger,
                    and pending approvals.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div
                    role="tablist"
                    aria-label="Analytics time period"
                    className="flex items-center gap-1 p-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 overflow-x-auto"
                  >
                    {(['hour', 'day', 'month', 'year', 'all'] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        role="tab"
                        aria-selected={horizon === h}
                        onClick={() => setHorizon(h)}
                        className={`px-2.5 py-1.5 rounded font-label text-label-sm whitespace-nowrap transition-colors cursor-pointer ${
                          horizon === h
                            ? 'bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {HORIZON_LABELS[h]}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleExportDashboardCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 font-label text-label-sm whitespace-nowrap cursor-pointer"
                  >
                    <MaterialIcon name="download" className="text-[16px]" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {/* Urgent Pending Approval Alert Banner */}
              {pendingStations.length > 0 && (
                <div className="rounded-md border border-amber-warning/40 dark:border-amber-700/60 bg-amber-soft dark:bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <MaterialIcon name="pending_actions" className="text-[20px] text-amber-warning dark:text-amber-300 shrink-0" />
                    <span className="font-label text-label-md text-slate-900 dark:text-amber-100">
                      {pendingStations.length} vendor charger{' '}
                      {pendingStations.length === 1 ? 'submission awaits' : 'submissions await'} Master Admin approval.
                    </span>
                  </div>
                  <a
                    href="#approval-queue"
                    onClick={(e) => {
                      e.preventDefault();
                      document.getElementById('approval-queue')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap"
                  >
                    Review Queue Below ↓
                  </a>
                </div>
              )}

              {/* Vehicles Charged & Revenue Across Time Horizons (Hour / Day / Month / Year / All-Time) */}
              <section
                aria-label="Vehicles charged across time periods"
                className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                    Vehicles Charged &amp; Revenue by Time Period
                  </h2>
                  <span className="font-mono text-label-sm text-slate-600 dark:text-slate-400 tabular-nums">
                    Live Bays: {dashboardAnalytics.chargingNowBays} charging · {dashboardAnalytics.heldNowBays} held ·{' '}
                    {dashboardAnalytics.availableBays}/{dashboardAnalytics.totalBays} free
                  </span>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
                  {(
                    [
                      { id: 'hour', title: 'Last 1 Hour', sub: 'Rolling 60 min' },
                      { id: 'day', title: 'Today (24 Hours)', sub: 'Rolling 24h' },
                      { id: 'month', title: 'This Month', sub: 'Calendar month' },
                      { id: 'year', title: 'This Year', sub: 'Calendar year' },
                      { id: 'all', title: 'All-Time Total', sub: `${allStations.length} Stations` },
                    ] as const
                  ).map((cell) => {
                    const stats = dashboardAnalytics.periodSummaries[cell.id];
                    const selected = horizon === cell.id;
                    return (
                      <button
                        key={cell.id}
                        type="button"
                        onClick={() => setHorizon(cell.id)}
                        className={`p-4 text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-emerald-soft/60 dark:bg-emerald-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-label text-label-sm ${
                              selected
                                ? 'text-light-primary dark:text-dark-primary'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {cell.title}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">{cell.sub}</span>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-headline-lg text-slate-900 dark:text-slate-100 tabular-nums">
                            {stats.vehiclesCharged}
                          </span>
                          <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                            {stats.vehiclesCharged === 1 ? 'vehicle' : 'vehicles'}
                          </span>
                        </div>
                        <div className="font-mono text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                          PKR {stats.totalRevPkr.toLocaleString('en-US')} · {stats.energyKwh} kWh
                        </div>
                        <div className="font-body text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {stats.holdFeesCount} paid {stats.holdFeesCount === 1 ? 'hold' : 'holds'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Selected Horizon Executive Highlights */}
              <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 dark:border-slate-800 rounded-md bg-light-surface dark:bg-slate-900 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
                <div className="p-4 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-slate-500 dark:text-slate-400">
                    Most-Used Station ({HORIZON_LABELS[horizon]})
                  </span>
                  <span className="font-title text-title-md text-slate-900 dark:text-slate-100 truncate">
                    {dashboardAnalytics.mostUsedStation
                      ? dashboardAnalytics.mostUsedStation.station.name
                      : 'No stations'}
                  </span>
                  <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                    {dashboardAnalytics.mostUsedStation
                      ? `${dashboardAnalytics.mostUsedStation.charges} vehicles charged · ${dashboardAnalytics.mostUsedStation.energyKwh} kWh`
                      : '—'}
                  </span>
                </div>

                <div className="p-4 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-slate-500 dark:text-slate-400">
                    Top Revenue Station ({HORIZON_LABELS[horizon]})
                  </span>
                  <span className="font-title text-title-md text-slate-900 dark:text-slate-100 truncate">
                    {dashboardAnalytics.topRevenueStation
                      ? dashboardAnalytics.topRevenueStation.station.name
                      : 'No stations'}
                  </span>
                  <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                    {dashboardAnalytics.topRevenueStation
                      ? `PKR ${dashboardAnalytics.topRevenueStation.totalRevPkr.toLocaleString('en-US')} (${dashboardAnalytics.topRevenueStation.revenueSharePct}% share)`
                      : 'PKR 0'}
                  </span>
                </div>

                <div className="p-4 flex flex-col gap-1">
                  <span className="font-label text-label-sm text-slate-500 dark:text-slate-400">
                    Network Settlement Volume ({HORIZON_LABELS[horizon]})
                  </span>
                  <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                    PKR {dashboardAnalytics.activeSummary.totalRevPkr.toLocaleString('en-US')}
                  </span>
                  <span className="font-mono text-label-sm text-slate-600 dark:text-slate-400 tabular-nums">
                    Charge: PKR {dashboardAnalytics.activeSummary.chargingRevPkr.toLocaleString('en-US')} · Holds: PKR{' '}
                    {dashboardAnalytics.activeSummary.holdRevPkr.toLocaleString('en-US')}
                  </span>
                </div>
              </div>

              {/* Activity Timeline Chart + Settlement Channels & Fleet Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Bar Chart: Activity Over Selected Horizon */}
                <section className="lg:col-span-7 rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-5 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                        {HORIZON_LABELS[horizon]} Charging Activity
                      </h2>
                      <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                        Breakdown across buckets for {HORIZON_LABELS[horizon].toLowerCase()}.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 p-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                      {(
                        [
                          { id: 'charges', label: 'Vehicles' },
                          { id: 'revenue', label: 'Revenue' },
                          { id: 'energy', label: 'kWh' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setChartMetric(m.id)}
                          className={`px-2.5 py-1 rounded font-label text-label-sm cursor-pointer ${
                            chartMetric === m.id
                              ? 'bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="h-44 pt-4 flex items-end gap-2 sm:gap-3 border-b border-slate-200 dark:border-slate-800 pb-2">
                    {dashboardAnalytics.buckets.map((bucket) => {
                      const val =
                        chartMetric === 'charges'
                          ? bucket.charges
                          : chartMetric === 'revenue'
                            ? bucket.revenue
                            : Math.round(bucket.energy * 10) / 10;
                      const heightPct = val > 0 ? Math.max(10, Math.round((val / dashboardAnalytics.maxBucketValue) * 100)) : 4;
                      const displayVal =
                        chartMetric === 'revenue'
                          ? val >= 1000
                            ? `${(val / 1000).toFixed(1)}k`
                            : String(val)
                          : String(val);

                      return (
                        <div key={bucket.label} className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 min-w-0">
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums truncate">
                            {displayVal}
                          </span>
                          <div className="w-full max-w-[38px] flex-1 flex items-end">
                            <div
                              title={`${bucket.label}: ${bucket.charges} vehicles · ${Math.round(bucket.energy * 10) / 10} kWh · PKR ${bucket.revenue.toLocaleString('en-US')}`}
                              style={{ height: `${heightPct}%` }}
                              className={`w-full rounded-t transition-all ${
                                val > 0
                                  ? 'bg-light-primary dark:bg-emerald-500'
                                  : 'bg-slate-200 dark:bg-slate-800'
                              }`}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-full">
                            {bucket.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                    <span>
                      Period Total: {dashboardAnalytics.activeSummary.vehiclesCharged} vehicles ·{' '}
                      {dashboardAnalytics.activeSummary.energyKwh} kWh
                    </span>
                    <span>PKR {dashboardAnalytics.activeSummary.totalRevPkr.toLocaleString('en-US')}</span>
                  </div>
                </section>

                {/* Settlement Channels & Fleet Models */}
                <section className="lg:col-span-5 rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-5 flex flex-col justify-between gap-5">
                  <div className="flex flex-col gap-3">
                    <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                      Payout Channels ({HORIZON_LABELS[horizon]})
                    </h2>
                    <div className="flex flex-col gap-2.5">
                      {dashboardAnalytics.channels.map((ch) => (
                        <div key={ch.method} className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-body-sm">
                            <span className="font-label text-slate-800 dark:text-slate-200">
                              {ch.method} ({ch.count})
                            </span>
                            <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                              PKR {ch.volumePkr.toLocaleString('en-US')} ({ch.pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              style={{ width: `${ch.pct}%` }}
                              className="h-full bg-light-primary dark:bg-emerald-500"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">
                        Registered EV Fleet Models
                      </h3>
                      <span className="font-mono text-label-sm text-slate-500 dark:text-slate-400 tabular-nums">
                        {dashboardAnalytics.userHistoricalSessions} total sessions
                      </span>
                    </div>
                    {dashboardAnalytics.topVehicles.length === 0 ? (
                      <p className="font-body text-body-sm text-slate-500 dark:text-slate-400">
                        No registered user EV profiles yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-800 text-body-sm">
                        {dashboardAnalytics.topVehicles.map((ev) => (
                          <div key={ev.model} className="py-1.5 flex items-center justify-between gap-2">
                            <span className="text-slate-800 dark:text-slate-200 truncate">{ev.model}</span>
                            <span className="font-mono text-label-sm text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                              {ev.drivers} EVs · {ev.sessions} charges · {ev.kwh} kWh
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* Station Revenue & Utilization Leaderboard */}
              <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                      Station Usage &amp; Revenue Breakdown ({HORIZON_LABELS[horizon]})
                    </h2>
                    <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      Compare most-used charging hubs, energy delivered, and PKR revenue generated per station.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                    {(
                      [
                        { id: 'revenue', label: 'Top Revenue' },
                        { id: 'charges', label: 'Most Used' },
                        { id: 'energy', label: 'Highest kWh' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setStationSort(s.id)}
                        className={`px-2.5 py-1 rounded font-label text-label-sm whitespace-nowrap cursor-pointer ${
                          stationSort === s.id
                            ? 'bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-label-sm font-label text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4">#</th>
                        <th className="py-2.5 px-4">Station &amp; Status</th>
                        <th className="py-2.5 px-4 text-right">Live Bays</th>
                        <th className="py-2.5 px-4 text-right">Vehicles Charged</th>
                        <th className="py-2.5 px-4 text-right">Paid Holds</th>
                        <th className="py-2.5 px-4 text-right">Energy (kWh)</th>
                        <th className="py-2.5 px-4 text-right">Charge Rev</th>
                        <th className="py-2.5 px-4 text-right">Hold Rev</th>
                        <th className="py-2.5 px-4 text-right">Total Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-body-sm">
                      {dashboardAnalytics.stationLeaderboard.map((row, idx) => {
                        const statusColor =
                          row.status === 'approved'
                            ? 'text-green-600 dark:text-dark-primary'
                            : row.status === 'pending'
                              ? 'text-amber-warning dark:text-amber-300'
                              : 'text-red-600 dark:text-red-400';
                        return (
                          <tr key={row.station.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                            <td className="py-2.5 px-4">
                              <div className="font-title text-slate-900 dark:text-slate-100">{row.station.name}</div>
                              <div className="text-label-sm text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                <span>{row.station.city}</span>
                                <span aria-hidden="true">·</span>
                                <span className={statusColor}>{row.status}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{row.station.payoutMethod ?? 'Raast'}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              {row.busyBays}/{row.totalBays} busy
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">
                              {row.charges}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {row.holds}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                              {row.energyKwh}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                              PKR {row.chargingRevPkr.toLocaleString('en-US')}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              PKR {row.holdRevPkr.toLocaleString('en-US')}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                PKR {row.totalRevPkr.toLocaleString('en-US')}
                              </div>
                              <div className="text-[11px] text-light-primary dark:text-dark-primary">
                                {row.revenueSharePct}% share
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Complete Platform Records Matrix (All Record Types) */}
              <section
                aria-label="All platform record summaries"
                className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                    All Platform Records Summary
                  </h2>
                  <span className="font-label text-label-sm text-slate-500 dark:text-slate-400">
                    Synchronized live from Firestore
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
                  <div className="p-4 flex flex-col justify-between gap-3">
                    <div className="flex flex-col gap-1.5 text-body-sm">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        Charging &amp; Stations
                      </span>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Approved Live</span>
                        <span className="font-mono tabular-nums">{stations.length}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Pending / Delisted</span>
                        <span className="font-mono tabular-nums">
                          {pendingStations.length} / {delistedStations.length}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Solar-Backed Hubs</span>
                        <span className="font-mono tabular-nums">
                          {dashboardAnalytics.solarBackedStations} / {allStations.length}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Avg Network Tariff</span>
                        <span className="font-mono tabular-nums">PKR {dashboardAnalytics.avgTariffPkr}/kWh</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('stations')}
                      className="text-left font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                    >
                      Open Stations Registry →
                    </button>
                  </div>

                  <div className="p-4 flex flex-col justify-between gap-3">
                    <div className="flex flex-col gap-1.5 text-body-sm">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        Users &amp; Voltra Plus
                      </span>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Drivers / Vendors</span>
                        <span className="font-mono tabular-nums">
                          {dashboardAnalytics.driverUsers} / {dashboardAnalytics.vendorUsers}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Voltra Plus Members</span>
                        <span className="font-mono tabular-nums">{plusMembersCount}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">User Wallet Float</span>
                        <span className="font-mono tabular-nums">
                          PKR {dashboardAnalytics.totalWalletFloatPkr.toLocaleString('en-US')}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('users')}
                      className="text-left font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                    >
                      Open Users &amp; Plans →
                    </button>
                  </div>

                  <div className="p-4 flex flex-col justify-between gap-3">
                    <div className="flex flex-col gap-1.5 text-body-sm">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        Marketplace &amp; Leads
                      </span>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Active / Paused Listings</span>
                        <span className="font-mono tabular-nums">
                          {dashboardAnalytics.activeMarketplace} / {dashboardAnalytics.pausedMarketplace}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Leads (New / Contacted)</span>
                        <span className="font-mono tabular-nums">
                          {dashboardAnalytics.newLeads} / {dashboardAnalytics.contactedLeads}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Closed Leads</span>
                        <span className="font-mono tabular-nums">{dashboardAnalytics.closedLeads}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Leads in Window</span>
                        <span className="font-mono tabular-nums">{dashboardAnalytics.leadsInHorizon}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('marketplace')}
                      className="text-left font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                    >
                      Open Marketplace Control →
                    </button>
                  </div>

                  <div className="p-4 flex flex-col justify-between gap-3">
                    <div className="flex flex-col gap-1.5 text-body-sm">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        Settlements &amp; Hosts
                      </span>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Total Payout Records</span>
                        <span className="font-mono tabular-nums">{stationPayouts.length}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Total Settled (PKR)</span>
                        <span className="font-mono tabular-nums">
                          {totalPayoutVolume.toLocaleString('en-US')}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Host Payout Accounts</span>
                        <span className="font-mono tabular-nums">{hostAccounts.length}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Host Applications</span>
                        <span className="font-mono tabular-nums">{adminHostApplications.length}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('operations')}
                      className="text-left font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                    >
                      Open Full Ledger →
                    </button>
                  </div>
                </div>
              </section>

              {/* Recent Transactions Feed for Selected Horizon */}
              <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                      Recent Charging &amp; Hold Records ({HORIZON_LABELS[horizon]})
                    </h2>
                    <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      Showing latest {Math.min(10, dashboardAnalytics.activePayouts.length)} of{' '}
                      {dashboardAnalytics.activePayouts.length} settled transactions in this period.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('operations')}
                    className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap cursor-pointer"
                  >
                    View All Records →
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-label-sm font-label text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4">Type</th>
                        <th className="py-2.5 px-4">Station</th>
                        <th className="py-2.5 px-4">Driver</th>
                        <th className="py-2.5 px-4 text-right">Energy</th>
                        <th className="py-2.5 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-body-sm">
                      {dashboardAnalytics.activePayouts.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-500 dark:text-slate-400">
                            No charging or bay-hold transactions recorded in {HORIZON_LABELS[horizon].toLowerCase()}.
                          </td>
                        </tr>
                      ) : (
                        dashboardAnalytics.activePayouts.slice(0, 10).map((tx) => (
                          <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-mono text-label-sm text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {tx.createdAtMs
                                ? new Date(tx.createdAtMs).toLocaleString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : tx.settledAt}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span
                                className={`font-label text-label-sm ${
                                  tx.paymentType === 'charging_session'
                                    ? 'text-light-primary dark:text-dark-primary'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {tx.paymentType === 'charging_session' ? 'EV Charge' : 'Paid Hold'}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 font-title text-slate-900 dark:text-slate-100">
                              {tx.stationName}
                            </td>
                            <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{tx.driverName}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              {tx.paymentType === 'charging_session' ? `${tx.energyKwh} kWh` : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap font-medium">
                              PKR {tx.amountPkr.toLocaleString('en-US')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Pending Charger Approval Queue */}
              <section
                id="approval-queue"
                className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900"
              >
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                      Charger Listing Approval Queue ({pendingStations.length})
                    </h2>
                    <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      New vendor charger submissions remain hidden from drivers until accepted here.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('stations')}
                    className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                  >
                    Manage All Stations →
                  </button>
                </div>

                {pendingStations.length === 0 ? (
                  <div className="p-8 text-center flex flex-col items-center gap-2">
                    <MaterialIcon name="verified" className="text-[28px] text-emerald-brand dark:text-dark-primary" />
                    <p className="font-title text-title-md text-slate-900 dark:text-slate-100">
                      No pending charger submissions
                    </p>
                    <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      All submitted charging stations have been reviewed.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {pendingStations.map((st) => {
                      const app = adminHostApplications.find((a) => a.stationId === st.id);
                      return (
                        <div
                          key={st.id}
                          className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2 text-label-sm font-label text-amber-warning dark:text-amber-300">
                              <span>Pending Review</span>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-600 dark:text-slate-400">{st.city}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                                {st.maxKw} kW / PKR {st.ratePkr}/kWh
                              </span>
                            </div>
                            <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">
                              {st.name}
                            </h3>
                            <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                              {st.address}
                              {app ? ` · Host: ${app.hostName} (${app.phone})` : ''}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === st.id}
                              onClick={() =>
                                void runAction(
                                  st.id,
                                  () => adminSetStationListingStatus(st.id, 'approved'),
                                  `Accepted "${st.name}" — now live on the Voltra Locator.`
                                )
                              }
                              className="px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 font-label text-label-md whitespace-nowrap cursor-pointer"
                            >
                              Accept Listing
                            </button>
                            <button
                              type="button"
                              disabled={busyId === st.id}
                              onClick={() =>
                                void runAction(
                                  st.id,
                                  () => adminSetStationListingStatus(st.id, 'delisted'),
                                  `Delisted "${st.name}".`
                                )
                              }
                              className="px-3.5 py-2 rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950 disabled:opacity-50 font-label text-label-md whitespace-nowrap cursor-pointer"
                            >
                              Reject / Delist
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditStation(st)}
                              className="px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-label text-label-md cursor-pointer"
                            >
                              Edit
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: CHARGING STATIONS REGISTRY */}
          {activeTab === 'stations' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                    Charging Stations Control
                  </h1>
                  <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                    Accept, delist, restore, edit tariff/hardware, or remove stations across Pakistan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddStation((v) => !v)}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md whitespace-nowrap cursor-pointer"
                >
                  {showAddStation ? 'Close New Station Form' : 'Publish Verified Station'}
                </button>
              </div>

              {showAddStation && (
                <form
                  onSubmit={(e) => void handleCreateVerifiedStation(e)}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-5 grid grid-cols-1 md:grid-cols-3 gap-4"
                >
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                      Station Name
                    </label>
                    <input
                      type="text"
                      required
                      value={newStName}
                      onChange={(e) => setNewStName(e.target.value)}
                      placeholder="e.g. Packages Mall Fast Hub"
                      className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                      City / Corridor
                    </label>
                    <select
                      value={newStCity}
                      onChange={(e) => setNewStCity(e.target.value as ChargingStation['city'])}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm"
                    >
                      <option value="Lahore">Lahore</option>
                      <option value="Islamabad">Islamabad</option>
                      <option value="Karachi">Karachi</option>
                      <option value="Motorway M-2">Motorway M-2</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                      Address
                    </label>
                    <input
                      type="text"
                      required
                      value={newStAddress}
                      onChange={(e) => setNewStAddress(e.target.value)}
                      placeholder="Sector, street, or service area"
                      className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                      Max Output (kW)
                    </label>
                    <input
                      type="number"
                      min={7}
                      max={500}
                      value={newStKw}
                      onChange={(e) => setNewStKw(Number(e.target.value))}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                      Bays &amp; Rate (PKR/kWh)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={newStBays}
                        onChange={(e) => setNewStBays(Number(e.target.value))}
                        aria-label="Number of bays"
                        className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm font-mono tabular-nums"
                      />
                      <input
                        type="number"
                        min={10}
                        max={500}
                        value={newStRate}
                        onChange={(e) => setNewStRate(Number(e.target.value))}
                        aria-label="Tariff PKR per kWh"
                        className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm font-mono tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex items-end gap-3">
                    <label className="inline-flex items-center gap-2 text-body-sm cursor-pointer pb-2">
                      <input
                        type="checkbox"
                        checked={newStBackup}
                        onChange={(e) => setNewStBackup(e.target.checked)}
                      />
                      <span>Solar/Gen Backup</span>
                    </label>
                    <button
                      type="submit"
                      disabled={busyId === 'create-station'}
                      className="ml-auto px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md cursor-pointer"
                    >
                      {busyId === 'create-station' ? 'Publishing...' : 'Publish Live'}
                    </button>
                  </div>
                </form>
              )}

              {/* Search & Status Filters */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="search"
                  value={stationSearch}
                  onChange={(e) => setStationSearch(e.target.value)}
                  placeholder="Search stations by name, city, or address..."
                  className="w-full sm:w-80 rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 px-3 py-2 text-body-sm"
                />
                <div className="flex items-center gap-1 p-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                  {(
                    [
                      { id: 'all', label: `All (${allStations.length})` },
                      { id: 'pending', label: `Pending (${pendingStations.length})` },
                      { id: 'approved', label: `Approved (${stations.length})` },
                      { id: 'delisted', label: `Delisted (${delistedStations.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStationFilter(tab.id)}
                      className={`px-3 py-1.5 rounded text-label-md font-label transition-colors whitespace-nowrap cursor-pointer ${
                        stationFilter === tab.id
                          ? 'bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Station Data Table */}
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-label-sm font-label text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Station &amp; Location</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Power</th>
                      <th className="py-3 px-4 text-right">Tariff</th>
                      <th className="py-3 px-4 text-right">Earned</th>
                      <th className="py-3 px-4 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-body-sm">
                    {filteredStations.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                          No charging stations match your current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredStations.map((st) => {
                        const status: StationListingStatus =
                          st.listingStatus ?? (st.pendingReview ? 'pending' : 'approved');
                        const statusColor =
                          status === 'approved'
                            ? 'text-green-600 dark:text-dark-primary'
                            : status === 'pending'
                              ? 'text-amber-warning dark:text-amber-300'
                              : 'text-red-600 dark:text-red-400';
                        const statusLabel =
                          status === 'approved' ? 'Approved Live' : status === 'pending' ? 'Pending Review' : 'Delisted';
                        return (
                          <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-3 px-4">
                              <div className="font-title text-slate-900 dark:text-slate-100">{st.name}</div>
                              <div className="text-body-sm text-slate-500 dark:text-slate-400">
                                {st.city} · {st.address}
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className={`font-label text-label-md ${statusColor}`}>{statusLabel}</span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              {st.maxKw} kW
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              PKR {st.ratePkr}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              PKR {(st.totalEarnedPkr ?? 0).toLocaleString('en-US')}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-2">
                                {status !== 'approved' && (
                                  <button
                                    type="button"
                                    disabled={busyId === st.id}
                                    onClick={() =>
                                      void runAction(
                                        st.id,
                                        () => adminSetStationListingStatus(st.id, 'approved'),
                                        `Approved & published "${st.name}".`
                                      )
                                    }
                                    className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm whitespace-nowrap cursor-pointer"
                                  >
                                    {status === 'delisted' ? 'Restore' : 'Accept'}
                                  </button>
                                )}
                                {status !== 'delisted' && (
                                  <button
                                    type="button"
                                    disabled={busyId === st.id}
                                    onClick={() =>
                                      void runAction(
                                        st.id,
                                        () => adminSetStationListingStatus(st.id, 'delisted'),
                                        `Delisted "${st.name}" from public driver locator.`
                                      )
                                    }
                                    className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-800 text-amber-warning dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-label text-label-sm whitespace-nowrap cursor-pointer"
                                  >
                                    Delist
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditStation(st)}
                                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-label text-label-sm whitespace-nowrap cursor-pointer"
                                >
                                  Edit
                                </button>
                                {confirmDeleteStationId === st.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={busyId === st.id}
                                      onClick={async () => {
                                        const ok = await runAction(
                                          st.id,
                                          () => adminDeleteStation(st.id),
                                          `Permanently deleted "${st.name}".`
                                        );
                                        if (ok) setConfirmDeleteStationId(null);
                                      }}
                                      className="px-2 py-1 rounded bg-red-600 text-white font-label text-label-sm whitespace-nowrap cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteStationId(null)}
                                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-label text-label-sm cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteStationId(st.id)}
                                    className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 font-label text-label-sm whitespace-nowrap cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: USERS & MEMBERSHIPS */}
          {activeTab === 'users' && (
            <div className="flex flex-col gap-5">
              <div>
                <h1 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                  Users &amp; Memberships
                </h1>
                <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                  Control driver/vendor roles, Voltra Plus upgrades, wallet adjustments, and admin privileges.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search users by name, email, phone, or city..."
                  className="w-full sm:w-80 rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 px-3 py-2 text-body-sm"
                />
                <div className="flex items-center gap-1 p-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 overflow-x-auto">
                  {(
                    [
                      { id: 'all', label: `All (${adminUsers.length})` },
                      { id: 'driver', label: 'Drivers' },
                      { id: 'vendor', label: 'Vendors' },
                      { id: 'plus', label: `Voltra Plus (${plusMembersCount})` },
                      { id: 'admin', label: 'Admins' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setUserFilter(tab.id)}
                      className={`px-3 py-1.5 rounded text-label-md font-label whitespace-nowrap cursor-pointer ${
                        userFilter === tab.id
                          ? 'bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-label-sm font-label text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Account</th>
                      <th className="py-3 px-4">Role &amp; Plan</th>
                      <th className="py-3 px-4 text-right">Wallet (PKR)</th>
                      <th className="py-3 px-4 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-body-sm">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-500 dark:text-slate-400">
                          No matching user accounts found.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr key={u.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4">
                            <div className="font-title text-slate-900 dark:text-slate-100">
                              {u.name}
                              {u.hasAdminGrant ? ' · Admin' : ''}
                            </div>
                            <div className="text-body-sm text-slate-500 dark:text-slate-400">
                              {u.email} · {u.homeCity}
                            </div>
                            <div className="text-[11px] font-label text-slate-500 dark:text-slate-400 mt-0.5">
                              {u.emailVerified ? 'Email Verified' : 'Email Unverified'} ·{' '}
                              {u.phoneVerified ? 'Mobile Verified' : 'Mobile Unverified'}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                aria-label={`Account type for ${u.name}`}
                                value={u.accountType}
                                disabled={busyId === u.uid}
                                onChange={(e) =>
                                  void runAction(
                                    u.uid,
                                    () =>
                                      adminUpdateUser(u.uid, {
                                        accountType: e.target.value as 'driver' | 'vendor',
                                      }),
                                    `Changed ${u.name}'s account type to ${e.target.value}.`
                                  )
                                }
                                className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-label-sm"
                              >
                                <option value="driver">Driver</option>
                                <option value="vendor">Vendor</option>
                              </select>
                              <select
                                aria-label={`Membership tier for ${u.name}`}
                                value={u.membershipTier}
                                disabled={busyId === u.uid}
                                onChange={(e) =>
                                  void runAction(
                                    u.uid,
                                    () =>
                                      adminUpdateUser(u.uid, {
                                        membershipTier: e.target.value as 'free' | 'plus',
                                      }),
                                    `Updated ${u.name}'s membership to ${
                                      e.target.value === 'plus' ? 'Voltra Plus' : 'Standard Free'
                                    }.`
                                  )
                                }
                                className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-label-sm"
                              >
                                <option value="free">Free Plan</option>
                                <option value="plus">Voltra Plus</option>
                              </select>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            {editingWalletUid === u.uid ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={10000000}
                                  value={walletDraft}
                                  onChange={(e) => setWalletDraft(e.target.value)}
                                  className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-right font-mono text-label-sm"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleSaveWallet(u)}
                                  className="px-2 py-1 rounded bg-light-primary text-light-on-primary text-label-sm font-label cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingWalletUid(null)}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-label-sm cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingWalletUid(u.uid);
                                  setWalletDraft(String(u.walletBalancePkr));
                                }}
                                className="hover:underline text-slate-900 dark:text-slate-100 cursor-pointer"
                              >
                                {u.walletBalancePkr.toLocaleString('en-US')}
                              </button>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={busyId === u.uid}
                                onClick={() =>
                                  void runAction(
                                    u.uid,
                                    () => adminUpdateUser(u.uid, { verified: !u.verified }),
                                    `${u.verified ? 'Removed' : 'Granted'} verified badge for ${u.name}.`
                                  )
                                }
                                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-label-sm font-label cursor-pointer"
                              >
                                {u.verified ? 'Verified' : 'Verify'}
                              </button>
                              {!u.isMasterEmail && (
                                <button
                                  type="button"
                                  disabled={busyId === u.uid}
                                  onClick={() =>
                                    void runAction(
                                      u.uid,
                                      () => adminToggleAdminGrant(u.uid, u.email, !u.hasAdminGrant),
                                      `${!u.hasAdminGrant ? 'Granted' : 'Revoked'} admin access for ${u.name}.`
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded font-label text-label-sm cursor-pointer ${
                                    u.hasAdminGrant
                                      ? 'border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300'
                                      : 'border border-emerald-border dark:border-emerald-800 text-light-primary dark:text-dark-primary'
                                  }`}
                                >
                                  {u.hasAdminGrant ? 'Revoke Admin' : 'Make Admin'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: MARKETPLACE CONTROL */}
          {activeTab === 'marketplace' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                    Marketplace Listings Control
                  </h1>
                  <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                    Activate, pause/delist, or remove EVs, wallboxes, and charging hardware listings.
                  </p>
                </div>
                <input
                  type="search"
                  value={marketSearch}
                  onChange={(e) => setMarketSearch(e.target.value)}
                  placeholder="Search listings or dealers..."
                  className="w-full sm:w-72 rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 px-3 py-2 text-body-sm"
                />
              </div>

              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-label-sm font-label text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Listing</th>
                      <th className="py-3 px-4">Partner</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Price</th>
                      <th className="py-3 px-4 text-right">Leads</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-body-sm">
                    {filteredMarketplace.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="font-title text-slate-900 dark:text-slate-100">{item.title}</div>
                          <div className="text-body-sm text-slate-500 dark:text-slate-400">
                            {item.badge} · {item.spec1}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{item.partner}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-label text-label-md ${
                              item.status === 'Active'
                                ? 'text-green-600 dark:text-dark-primary'
                                : 'text-amber-warning dark:text-amber-300'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          {item.price}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{item.leadsCount}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() =>
                                void runAction(
                                  item.id,
                                  () =>
                                    updateSellerProduct(item.id, {
                                      status: item.status === 'Active' ? 'Paused' : 'Active',
                                    }),
                                  `Set "${item.title}" to ${item.status === 'Active' ? 'Paused' : 'Active'}.`
                                )
                              }
                              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-label text-label-sm cursor-pointer"
                            >
                              {item.status === 'Active' ? 'Pause / Delist' : 'Activate'}
                            </button>
                            {confirmDeleteMarketId === item.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ok = await runAction(
                                      item.id,
                                      () => deleteSellerProduct(item.id),
                                      `Deleted listing "${item.title}".`
                                    );
                                    if (ok) setConfirmDeleteMarketId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-red-600 text-white font-label text-label-sm cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMarketId(null)}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-label text-label-sm cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMarketId(item.id)}
                                className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 font-label text-label-sm cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: HOST APPLICATIONS, LEADS & PAYOUT LEDGER */}
          {activeTab === 'operations' && (
            <div className="flex flex-col gap-6">
              <div>
                <h1 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                  Applications, Buyer Leads &amp; Payout Ledger
                </h1>
                <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                  Network-wide host onboarding contacts, marketplace buyer leads, and settled station payouts.
                </p>
              </div>

              {/* Host Applications */}
              <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                    Host Contact Applications ({adminHostApplications.length})
                  </h2>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-label-sm font-label text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Operator</th>
                      <th className="py-2.5 px-4">Phone</th>
                      <th className="py-2.5 px-4">Station ID</th>
                      <th className="py-2.5 px-4">Payout Channel</th>
                      <th className="py-2.5 px-4 text-right">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-body-sm">
                    {adminHostApplications.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                          No host contact applications recorded yet.
                        </td>
                      </tr>
                    ) : (
                      adminHostApplications.map((app) => {
                        const acct = hostAccounts.find((a) => a.stationId === app.stationId);
                        return (
                          <tr key={app.id}>
                            <td className="py-2.5 px-4 font-title">{app.hostName}</td>
                            <td className="py-2.5 px-4 font-mono">{app.phone}</td>
                            <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">{app.stationId}</td>
                            <td className="py-2.5 px-4">{acct ? acct.payoutLabel : 'Pending setup'}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">{app.createdAt}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </section>

              {/* Platform Buyer Leads */}
              <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                    All Marketplace Buyer Leads ({buyerLeads.length})
                  </h2>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-label-sm font-label text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Buyer</th>
                      <th className="py-2.5 px-4">Product</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-body-sm">
                    {buyerLeads.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-500 dark:text-slate-400">
                          No buyer inquiries submitted yet.
                        </td>
                      </tr>
                    ) : (
                      buyerLeads.map((lead) => (
                        <tr key={lead.id}>
                          <td className="py-2.5 px-4">
                            <div className="font-title">{lead.buyerName}</div>
                            <div className="font-mono text-label-sm text-slate-500 dark:text-slate-400">
                              {lead.phone}
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div>{lead.productTitle}</div>
                            <div className="text-label-sm text-slate-500 dark:text-slate-400">{lead.inquiryType}</div>
                          </td>
                          <td className="py-2.5 px-4">
                            <select
                              value={lead.status}
                              onChange={(e) =>
                                void runAction(
                                  lead.id,
                                  () => updateLeadStatus(lead.id, e.target.value as BuyerLead['status']),
                                  `Updated lead status for ${lead.buyerName}.`
                                )
                              }
                              className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-label-sm"
                            >
                              <option value="New">New</option>
                              <option value="Contacted">Contacted</option>
                              <option value="Closed">Closed</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(
                                  lead.id,
                                  () => deleteLead(lead.id),
                                  `Removed lead from ${lead.buyerName}.`
                                )
                              }
                              className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 font-label text-label-sm cursor-pointer"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </section>

              {/* Network Payouts Ledger */}
              <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                    Network Direct Settlements ({stationPayouts.length})
                  </h2>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-label-sm font-label text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Station</th>
                      <th className="py-2.5 px-4">Driver</th>
                      <th className="py-2.5 px-4">Destination</th>
                      <th className="py-2.5 px-4 text-right">Energy</th>
                      <th className="py-2.5 px-4 text-right">Amount (PKR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-body-sm">
                    {stationPayouts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">
                          No charging or hold settlements recorded yet.
                        </td>
                      </tr>
                    ) : (
                      stationPayouts.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 px-4 font-title">{p.stationName}</td>
                          <td className="py-2.5 px-4">{p.driverName}</td>
                          <td className="py-2.5 px-4 font-mono text-label-sm">{p.payoutDestinationMasked}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{p.energyKwh} kWh</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {p.amountPkr.toLocaleString('en-US')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Edit Station Modal */}
      {editingStation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-station-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleSaveStationEdit(e)}
            className="w-full max-w-lg rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-6 flex flex-col gap-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="edit-station-title" className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                Edit Charging Station
              </h2>
              <button
                type="button"
                onClick={() => setEditingStation(null)}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <MaterialIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">Station Name</label>
              <input
                type="text"
                required
                value={editStName}
                onChange={(e) => setEditStName(e.target.value)}
                className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">City / Corridor</label>
                <select
                  value={editStCity}
                  onChange={(e) => setEditStCity(e.target.value as ChargingStation['city'])}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm"
                >
                  <option value="Lahore">Lahore</option>
                  <option value="Islamabad">Islamabad</option>
                  <option value="Karachi">Karachi</option>
                  <option value="Motorway M-2">Motorway M-2</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">Address</label>
                <input
                  type="text"
                  required
                  value={editStAddress}
                  onChange={(e) => setEditStAddress(e.target.value)}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">Tariff (PKR)</label>
                <input
                  type="number"
                  min={10}
                  max={500}
                  value={editStRate}
                  onChange={(e) => setEditStRate(Number(e.target.value))}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm font-mono tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">Max kW</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={editStKw}
                  onChange={(e) => setEditStKw(Number(e.target.value))}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm font-mono tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-slate-700 dark:text-slate-300">Solar %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editStSolar}
                  onChange={(e) => setEditStSolar(Number(e.target.value))}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-body-sm cursor-pointer">
              <input
                type="checkbox"
                checked={editStBackup}
                onChange={(e) => setEditStBackup(e.target.checked)}
              />
              <span>Solar + Generator Backup Verified</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStation(null)}
                className="px-4 py-2 rounded border border-slate-300 dark:border-slate-700 font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === editingStation.id}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
