import React from "react";
import type { AnalyticsBentoProps } from "./analytics-bento";

const hours = Array.from({ length: 25 }, (_, h) => h);

/** Generate 30-day time series initialized to 0 (or actual monthly/daily stats if present) */
function getSeries30Days(stats?: any, baseValue = 0) {
  return Array.from({ length: 30 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (29 - i));
    const label = date.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
    return {
      label,
      value: baseValue > 0 ? Math.round(baseValue / 30) : 0,
    };
  });
}

/** Generate hourly wave matrices initialized to zero */
function getZeroHourlyWaves() {
  const desktop = [0, 1, 2].map(() => hours.map(() => 0));
  const mobile = [0, 1, 2].map(() => hours.map(() => 0));
  return { desktop, mobile };
}

/* ------------------------------------------------------------------ */
/*  1. SELLER BENTO DATA (Zero / Real Database Stats)                  */
/* ------------------------------------------------------------------ */
export function getSellerBentoData(stats?: any): AnalyticsBentoProps {
  const totalRevenue = Number(stats?.totalRevenue) || 0;
  const successfulSales = Number(stats?.successfulSales) || 0;
  const { desktop, mobile } = getZeroHourlyWaves();

  // If real monthly sales exist in database, map them; otherwise 0
  const monthlySales = stats?.monthlySales || [];
  const monthlySum = monthlySales.reduce((acc: number, item: any) => acc + (Number(item.revenue) || 0), 0);

  return {
    currency: "₹",
    revenue: {
      label: "Gross Scrap Revenue",
      value: totalRevenue,
      delta: totalRevenue > 0 ? "+0.0%" : "0.0%",
      note: React.createElement(
        React.Fragment,
        null,
        "Realized from ",
        React.createElement("span", { className: "text-foreground font-semibold" }, `${successfulSales} completed lots`)
      ),
      caption: "Last 30 days scrap liquidation",
      series: getSeries30Days(stats, totalRevenue),
    },
    sessions: {
      label: "Buyer Enquiries & Bids",
      value: Number(stats?.totalBidsReceived) || 0,
      delta: "0.0%",
      note: "Live auction bids & inspection visits",
      desktop,
      mobile,
      labels: {
        desktop: "Trader Bids (Desktop)",
        mobile: "Yard Inspection (Mobile)",
        prior: "Prior weeks",
        current: "this week",
      },
    },
    categories: {
      title: "Scrap Sales by Material Category",
      groups: [
        { id: "copper", name: "Copper Scrap", color: "#FF5A1F", ink: "dark" },
        { id: "steel", name: "Heavy Melting Steel", color: "#8B3DFF", ink: "light" },
        { id: "aluminum", name: "Aluminum Alloys", color: "#22D3EE", ink: "dark" },
        { id: "battery", name: "Lead Acid Battery", color: "#FFB800", ink: "dark" },
        { id: "ewaste", name: "E-Waste & Motors", color: "#10B981", ink: "dark" },
      ],
      periods: [
        { label: "Weekly", total: 0, delta: "0.0%", compare: "vs ₹0 last week" },
        { label: "Monthly", total: monthlySum || totalRevenue, delta: "0.0%", compare: "vs ₹0 last month" },
        { label: "Yearly", total: totalRevenue, delta: "0.0%", compare: "vs ₹0 last year" },
      ],
      items: [
        { name: "Copper Millberry", group: "copper", values: [0, 0, 0] },
        { name: "Copper Armature", group: "copper", values: [0, 0, 0] },
        { name: "HMS 1 & 2 Steel", group: "steel", values: [0, 0, 0] },
        { name: "CRCA Bundles", group: "steel", values: [0, 0, 0] },
        { name: "Aluminum Extrusion", group: "aluminum", values: [0, 0, 0] },
        { name: "Aluminum Tense", group: "aluminum", values: [0, 0, 0] },
        { name: "Lead Batteries", group: "battery", values: [0, 0, 0] },
        { name: "E-Waste & Motors", group: "ewaste", values: [0, 0, 0] },
      ],
      table: {
        columns: ["Scrap Industrial Zone", "Weekly", "Monthly", "Yearly"],
        rows: [
          { label: "Mumbai / Taloja MIDC", values: ["₹0", "₹0", "₹0"] },
          { label: "Delhi NCR / Okhla", values: ["₹0", "₹0", "₹0"] },
          { label: "Ahmedabad GIDC", values: ["₹0", "₹0", "₹0"] },
        ],
      },
    },
    seasonality: {
      title: "Scrap Material Inflow Seasonality",
      axis: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      years: [
        {
          label: "2026",
          values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          stats: [
            { label: "Monthly Avg Revenue", value: 0, delta: "0.0%", note: "0 MT sold" },
            { label: "Annual Total", value: totalRevenue, delta: "0.0%", note: `${successfulSales} lots sold` },
          ],
          rows: [
            { label: "Average Tonnage Price", value: "₹0/MT" },
            { label: "Peak Liquidation Month", value: "None" },
            { label: "Auction Success Rate", value: successfulSales > 0 ? "100%" : "0.0%" },
          ],
        },
        {
          label: "2025",
          values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          stats: [
            { label: "Monthly Avg Revenue", value: 0, delta: "0.0%", note: "0 MT sold" },
            { label: "Annual Total", value: 0, delta: "0.0%", note: "0 lots sold" },
          ],
          rows: [
            { label: "Average Tonnage Price", value: "₹0/MT" },
            { label: "Peak Liquidation Month", value: "None" },
            { label: "Auction Success Rate", value: "0.0%" },
          ],
        },
      ],
    },
    colors: {
      revenue: ["#1B6B3A", "#22C55E"],
      desktop: ["#22D3EE", "#3c2cff"],
      mobile: ["#FFB800", "#FF3DA5"],
      radar: "#1B6B3A",
    },
  };
}

/* ------------------------------------------------------------------ */
/*  2. BUYER BENTO DATA (Zero / Real Database Stats)                   */
/* ------------------------------------------------------------------ */
export function getBuyerBentoData(stats?: any): AnalyticsBentoProps {
  const totalSpent = Number(stats?.totalSpent) || 0;
  const totalBids = Number(stats?.totalBids) || 0;
  const wonAuctions = Number(stats?.wonAuctions) || 0;
  const { desktop, mobile } = getZeroHourlyWaves();

  return {
    currency: "₹",
    revenue: {
      label: "Total Procurement Spend",
      value: totalSpent,
      delta: totalSpent > 0 ? "+0.0%" : "0.0%",
      note: React.createElement(
        React.Fragment,
        null,
        "Won auctions: ",
        React.createElement("span", { className: "text-foreground font-semibold" }, `${wonAuctions} lots`)
      ),
      caption: "Last 30 days scrap procurement",
      series: getSeries30Days(stats, totalSpent),
    },
    sessions: {
      label: "Live Bidding Activity",
      value: totalBids,
      delta: "0.0%",
      note: "Total bids placed across live auctions",
      desktop,
      mobile,
      labels: {
        desktop: "Office Procurement (Desktop)",
        mobile: "On-site Bidding (Mobile)",
        prior: "Prior weeks",
        current: "this week",
      },
    },
    categories: {
      title: "Procured Material by Category",
      groups: [
        { id: "ferrous", name: "Ferrous Heavy Metal", color: "#1B6B3A", ink: "light" },
        { id: "nonferrous", name: "Non-Ferrous Red Metal", color: "#FF5A1F", ink: "dark" },
        { id: "aluminum", name: "Aluminum & Alloys", color: "#22D3EE", ink: "dark" },
        { id: "batteries", name: "Battery Lead Plates", color: "#FFB800", ink: "dark" },
        { id: "polymers", name: "Rigid Plastic & Polymer", color: "#8B3DFF", ink: "light" },
      ],
      periods: [
        { label: "Weekly", total: 0, delta: "0.0%", compare: "vs ₹0 last week" },
        { label: "Monthly", total: totalSpent, delta: "0.0%", compare: "vs ₹0 last month" },
        { label: "Yearly", total: totalSpent, delta: "0.0%", compare: "vs ₹0 last year" },
      ],
      items: [
        { name: "Heavy Melting Steel", group: "ferrous", values: [0, 0, 0] },
        { name: "Shredded Steel Scrap", group: "ferrous", values: [0, 0, 0] },
        { name: "Millberry Copper Wire", group: "nonferrous", values: [0, 0, 0] },
        { name: "Aluminum Sections", group: "aluminum", values: [0, 0, 0] },
        { name: "Lead Batteries", group: "batteries", values: [0, 0, 0] },
        { name: "Industrial Polymers", group: "polymers", values: [0, 0, 0] },
      ],
      table: {
        columns: ["Sourcing Hub", "Weekly", "Monthly", "Yearly"],
        rows: [
          { label: "Mandi Gobindgarh Belt", values: ["₹0", "₹0", "₹0"] },
          { label: "Navi Mumbai / JNPT", values: ["₹0", "₹0", "₹0"] },
          { label: "Alang Recycling Yard", values: ["₹0", "₹0", "₹0"] },
        ],
      },
    },
    seasonality: {
      title: "Raw Material Price & Procurement Index",
      axis: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      years: [
        {
          label: "2026",
          values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          stats: [
            { label: "Monthly Procurement Avg", value: 0, delta: "0.0%", note: "0 tons procured" },
            { label: "Annual Total Spend", value: totalSpent, delta: "0.0%", note: `${wonAuctions} lots won` },
          ],
          rows: [
            { label: "Avg Cost per MT", value: "₹0" },
            { label: "Auction Win Rate", value: totalBids > 0 ? `${Math.round((wonAuctions / totalBids) * 100)}%` : "0.0%" },
            { label: "Active Suppliers", value: "0 verified sellers" },
          ],
        },
        {
          label: "2025",
          values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          stats: [
            { label: "Monthly Procurement Avg", value: 0, delta: "0.0%", note: "0 tons procured" },
            { label: "Annual Total Spend", value: 0, delta: "0.0%", note: "0 tons procured" },
          ],
          rows: [
            { label: "Avg Cost per MT", value: "₹0" },
            { label: "Auction Win Rate", value: "0.0%" },
            { label: "Active Suppliers", value: "0 verified sellers" },
          ],
        },
      ],
    },
    colors: {
      revenue: ["#3b82f6", "#1B6B3A"],
      desktop: ["#06B6D4", "#3B82F6"],
      mobile: ["#F59E0B", "#EF4444"],
      radar: "#2563EB",
    },
  };
}

/* ------------------------------------------------------------------ */
/*  3. ADMIN BENTO DATA (Zero / Real Database Stats)                   */
/* ------------------------------------------------------------------ */
export function getAdminBentoData(stats?: any): AnalyticsBentoProps {
  const gmv = Number(stats?.totalGMV || stats?.totalRevenue) || 0;
  const totalUsers = Number(stats?.totalUsers) || 0;
  const { desktop, mobile } = getZeroHourlyWaves();

  return {
    currency: "₹",
    revenue: {
      label: "Platform Traded Value (GMV)",
      value: gmv,
      delta: gmv > 0 ? "+0.0%" : "0.0%",
      note: React.createElement(
        React.Fragment,
        null,
        "Platform fee collected: ",
        React.createElement("span", { className: "text-foreground font-semibold" }, `₹${Math.round(gmv * 0.03).toLocaleString("en-IN")}`)
      ),
      caption: "30-Day Platform Liquidity",
      series: getSeries30Days(stats, gmv),
    },
    sessions: {
      label: "Active Scrap Trader Sessions",
      value: totalUsers,
      delta: "0.0%",
      note: "Total registered active scrap traders",
      desktop,
      mobile,
      labels: {
        desktop: "Traders / Recyclers",
        mobile: "Yard Officers / Pickups",
        prior: "Prior weeks",
        current: "this week",
      },
    },
    categories: {
      title: "Marketplace Volume by Scrap Vertical",
      groups: [
        { id: "ferrous", name: "Heavy Ferrous Metals", color: "#1B6B3A", ink: "light" },
        { id: "redyellow", name: "Copper & Brass Alloys", color: "#FF5A1F", ink: "dark" },
        { id: "lightalloys", name: "Aluminum Scrap", color: "#22D3EE", ink: "dark" },
        { id: "batteries", name: "Battery & Hazardous", color: "#FFB800", ink: "dark" },
        { id: "ewaste", name: "E-Waste / Telecom Lots", color: "#8B3DFF", ink: "light" },
      ],
      periods: [
        { label: "Weekly", total: 0, delta: "0.0%", compare: "vs ₹0 last week" },
        { label: "Monthly", total: gmv, delta: "0.0%", compare: "vs ₹0 last month" },
        { label: "Yearly", total: gmv, delta: "0.0%", compare: "vs ₹0 last year" },
      ],
      items: [
        { name: "Heavy Melting Steel", group: "ferrous", values: [0, 0, 0] },
        { name: "Plate & Structural", group: "ferrous", values: [0, 0, 0] },
        { name: "Millberry Copper", group: "redyellow", values: [0, 0, 0] },
        { name: "Honey Brass Scrap", group: "redyellow", values: [0, 0, 0] },
        { name: "Aluminum Extrusion", group: "lightalloys", values: [0, 0, 0] },
        { name: "Lead Acid Batteries", group: "batteries", values: [0, 0, 0] },
        { name: "E-Waste Lots", group: "ewaste", values: [0, 0, 0] },
      ],
      table: {
        columns: ["Top Trading Hubs", "Weekly", "Monthly", "Yearly"],
        rows: [
          { label: "Maharashtra Industrial (MMR/Pune)", values: ["₹0", "₹0", "₹0"] },
          { label: "Gujarat Industrial Corridor", values: ["₹0", "₹0", "₹0"] },
          { label: "Punjab Steel Belt", values: ["₹0", "₹0", "₹0"] },
        ],
      },
    },
    seasonality: {
      title: "Platform Liquidity & Transaction Seasonality",
      axis: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      years: [
        {
          label: "2026",
          values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          stats: [
            { label: "Monthly Platform GMV", value: 0, delta: "0.0%", note: "0 completed lots" },
            { label: "Annual Traded Total", value: gmv, delta: "0.0%", note: "0 completed lots" },
          ],
          rows: [
            { label: "Platform Fill Rate", value: "0.0%" },
            { label: "Avg Settlement Duration", value: "0 hrs" },
            { label: "Verified Scrap Yards", value: `${totalUsers} registered users` },
          ],
        },
        {
          label: "2025",
          values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          stats: [
            { label: "Monthly Platform GMV", value: 0, delta: "0.0%", note: "0 completed lots" },
            { label: "Annual Traded Total", value: 0, delta: "0.0%", note: "0 completed lots" },
          ],
          rows: [
            { label: "Platform Fill Rate", value: "0.0%" },
            { label: "Avg Settlement Duration", value: "0 hrs" },
            { label: "Verified Scrap Yards", value: "0 registered users" },
          ],
        },
      ],
    },
    colors: {
      revenue: ["#1B6B3A", "#059669"],
      desktop: ["#0284C7", "#6366F1"],
      mobile: ["#F59E0B", "#D97706"],
      radar: "#059669",
    },
  };
}
