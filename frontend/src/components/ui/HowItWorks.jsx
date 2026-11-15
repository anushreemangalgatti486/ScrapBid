import React, { useState, useEffect, useRef } from 'react'
import {
  Handshake,
  UserCheck,
  FileText,
  Zap,
  Users,
  Truck,
  IndianRupee,
  Eye,
  Gavel,
  CheckCircle2,
  Recycle,
  ArrowDown,
  Play,
  Pause,
  RotateCcw,
} from 'lucide-react'
import './HowItWorks.css'

const SELLER_STEPS = [
  {
    id: 's-1',
    number: '01',
    title: 'List Scrap',
    desc: 'Add material details & photos',
    icon: <FileText size={22} />,
    col: 2,
  },
  {
    id: 's-2',
    number: '02',
    title: 'Listing Goes Live',
    desc: 'Visible to verified buyers',
    icon: <Zap size={22} />,
    col: 3,
  },
  {
    id: 's-3',
    number: '03',
    title: 'Receive Bids',
    desc: 'Compare competitive bids',
    icon: <Users size={22} />,
    col: 4,
  },
  {
    id: 's-4',
    number: '04',
    title: 'Pickup & Weigh',
    desc: 'Buyer picks up & material is weighed',
    icon: <Truck size={22} />,
    col: 5,
  },
  {
    id: 's-5',
    number: '05',
    title: 'Payment Received',
    desc: 'Get paid securely',
    icon: <IndianRupee size={22} />,
    col: 6,
  },
]

const BUYER_STEPS = [
  {
    id: 'b-1',
    number: '01',
    title: 'Browse Scrap',
    desc: 'Explore live listings',
    icon: <Eye size={22} />,
    col: 2,
  },
  {
    id: 'b-2',
    number: '02',
    title: 'View Details',
    desc: 'Check photos, quantity & details',
    icon: <FileText size={22} />,
    col: 3,
  },
  {
    id: 'b-3',
    number: '03',
    title: 'Place Bid',
    desc: 'Bid your best price',
    icon: <Gavel size={22} />,
    col: 4,
  },
  {
    id: 'b-4',
    number: '04',
    title: 'Get Selected',
    desc: 'Win the selected listing',
    icon: <CheckCircle2 size={22} />,
    col: 5,
  },
  {
    id: 'b-5',
    number: '05',
    title: 'Pickup & Payment',
    desc: 'Complete pickup & payment',
    icon: <Truck size={22} />,
    col: 6,
  },
]

// Sequence timing in milliseconds (fast, snappy & flowing)
const STEP_TIMINGS = {
  1: 360,  // List Scrap (green)
  2: 360,  // Listing Goes Live (green)
  3: 500,  // Bubble travels: Receive Bids -> Place Bid (no color on 3)
  4: 360,  // Browse Scrap (blue)
  5: 360,  // View Details (blue)
  6: 360,  // Place Bid (blue)
  7: 500,  // Bubble travels: Place Bid -> Receive Bids
  8: 360,  // Receive Bids (green)
  9: 420,  // Parallel: Pickup & Weigh (green) + Get Selected (blue)
  10: 360, // Pickup & Payment (blue)
  11: 420, // Payment Received (green)
  12: 800  // Completed deal celebration hold
}

// Step captions and details for live status narrative
const STEP_STORIES = {
  1: { tag: 'Step 1/11', role: 'seller', title: 'Seller Lists Scrap', text: 'Seller inputs scrap specifications, grade, quantity & photos.' },
  2: { tag: 'Step 2/11', role: 'seller', title: 'Listing Goes Live', text: 'Lot is broadcasted instantly to verified buyers pan-India.' },
  3: { tag: 'Step 3/11', role: 'system', title: 'Connecting to ScrapBid', text: 'Lot details flow down through the ScrapBid Marketplace live auction engine.' },
  4: { tag: 'Step 4/11', role: 'buyer',  title: 'Buyers Browse Scrap', text: 'Verified scrap buyers explore the fresh material listing.' },
  5: { tag: 'Step 5/11', role: 'buyer',  title: 'Buyers View Details', text: 'Buyers evaluate specifications, location, test reports & terms.' },
  6: { tag: 'Step 6/11', role: 'buyer',  title: 'Buyer Places Bid', text: 'Buyer enters competitive quote in the real-time bidding room.' },
  7: { tag: 'Step 7/11', role: 'system', title: 'Bid Transmitted', text: 'High bid routes back through ScrapBid Marketplace to seller.' },
  8: { tag: 'Step 8/11', role: 'seller', title: 'Seller Receives Bids', text: 'Seller reviews competitive offers and selects highest bid.' },
  9: { tag: 'Step 9/11', role: 'both',   title: 'Deal Matched', text: 'Winner gets selected & truck dispatch/weighment is scheduled.' },
  10: { tag: 'Step 10/11', role: 'buyer', title: 'Pickup & Payment', text: 'Buyer completes collection, weighment check & settles transaction.' },
  11: { tag: 'Step 11/11', role: 'seller', title: 'Payment Received', text: 'Seller receives verified payment — deal securely concluded!' },
  12: { tag: 'Completed 🎉', role: 'success', title: 'Full Cycle Complete', text: 'Transparent, end-to-end scrap trading on ScrapBid.' },
}

export default function HowItWorks() {
  const [stepIndex, setStepIndex] = useState(1)
  const [isPaused, setIsPaused] = useState(false)
  const timerRef = useRef(null)

  // Compute state of illuminated cards according to user's exact specification:
  // 1: List Scrap (green)
  // 2: Listing Goes Live (green)
  // 3: Bubble moves from Receive Bids to Place Bid without making either green or blue!
  // 4: Browse Scrap (blue)
  // 5: View Details (blue)
  // 6: Place Bid (blue)
  // 7: Bubble moves from Place Bid to Receive Bids
  // 8: Receive Bids (green)
  // 9: Parallely Pickup & Weigh (green) and Get Selected (blue)
  // 10: Pickup & Payment (blue)
  // 11: Payment Received (green)
  // 12: Celebration complete
  const flowState = React.useMemo(() => {
    switch (stepIndex) {
      case 1:
        return {
          sellerLit: ['s-1'],
          buyerLit: [],
          activeSeller: 's-1',
          activeBuyer: null,
          bubble: null,
          sellerTrackPct: '15%',
          buyerTrackPct: '0%',
        }
      case 2:
        return {
          sellerLit: ['s-1', 's-2'],
          buyerLit: [],
          activeSeller: 's-2',
          activeBuyer: null,
          bubble: null,
          sellerTrackPct: '35%',
          buyerTrackPct: '0%',
        }
      case 3:
        return {
          sellerLit: ['s-1', 's-2'],
          buyerLit: [],
          activeSeller: null,
          activeBuyer: null,
          bubble: 'down', // Bubble travels: Receive Bids (s-3) -> Place Bid (b-3) without color!
          sellerTrackPct: '35%',
          buyerTrackPct: '0%',
        }
      case 4:
        return {
          sellerLit: ['s-1', 's-2'],
          buyerLit: ['b-1'],
          activeSeller: null,
          activeBuyer: 'b-1',
          bubble: null,
          sellerTrackPct: '35%',
          buyerTrackPct: '15%',
        }
      case 5:
        return {
          sellerLit: ['s-1', 's-2'],
          buyerLit: ['b-1', 'b-2'],
          activeSeller: null,
          activeBuyer: 'b-2',
          bubble: null,
          sellerTrackPct: '35%',
          buyerTrackPct: '35%',
        }
      case 6:
        return {
          sellerLit: ['s-1', 's-2'],
          buyerLit: ['b-1', 'b-2', 'b-3'],
          activeSeller: null,
          activeBuyer: 'b-3',
          bubble: null,
          sellerTrackPct: '35%',
          buyerTrackPct: '55%',
        }
      case 7:
        return {
          sellerLit: ['s-1', 's-2'],
          buyerLit: ['b-1', 'b-2', 'b-3'],
          activeSeller: null,
          activeBuyer: null,
          bubble: 'up', // Bubble travels: Place Bid (b-3) -> Receive Bids (s-3)
          sellerTrackPct: '35%',
          buyerTrackPct: '55%',
        }
      case 8:
        return {
          sellerLit: ['s-1', 's-2', 's-3'],
          buyerLit: ['b-1', 'b-2', 'b-3'],
          activeSeller: 's-3',
          activeBuyer: null,
          bubble: null,
          sellerTrackPct: '55%',
          buyerTrackPct: '55%',
        }
      case 9:
        return {
          sellerLit: ['s-1', 's-2', 's-3', 's-4'],
          buyerLit: ['b-1', 'b-2', 'b-3', 'b-4'],
          activeSeller: 's-4',
          activeBuyer: 'b-4',
          bubble: null,
          sellerTrackPct: '75%',
          buyerTrackPct: '75%',
        }
      case 10:
        return {
          sellerLit: ['s-1', 's-2', 's-3', 's-4'],
          buyerLit: ['b-1', 'b-2', 'b-3', 'b-4', 'b-5'],
          activeSeller: null,
          activeBuyer: 'b-5',
          bubble: null,
          sellerTrackPct: '75%',
          buyerTrackPct: '100%',
        }
      case 11:
        return {
          sellerLit: ['s-1', 's-2', 's-3', 's-4', 's-5'],
          buyerLit: ['b-1', 'b-2', 'b-3', 'b-4', 'b-5'],
          activeSeller: 's-5',
          activeBuyer: null,
          bubble: null,
          sellerTrackPct: '100%',
          buyerTrackPct: '100%',
        }
      case 12:
      default:
        return {
          sellerLit: ['s-1', 's-2', 's-3', 's-4', 's-5'],
          buyerLit: ['b-1', 'b-2', 'b-3', 'b-4', 'b-5'],
          activeSeller: null,
          activeBuyer: null,
          bubble: null,
          sellerTrackPct: '100%',
          buyerTrackPct: '100%',
          isCelebration: true,
        }
    }
  }, [stepIndex])

  // Automatic Step Cycling Timer
  useEffect(() => {
    if (isPaused) return

    const duration = STEP_TIMINGS[stepIndex] || 360

    timerRef.current = setTimeout(() => {
      setStepIndex((prev) => (prev >= 12 ? 1 : prev + 1))
    }, duration)

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [stepIndex, isPaused])

  const story = STEP_STORIES[stepIndex] || STEP_STORIES[1]

  const handleReplay = () => {
    setStepIndex(1)
  }

  return (
    <section className="hiw-section" id="how-it-works">
      <div className="hiw-container">
        {/* ── Section Header ── */}
        <div className="hiw-header">
          <div className="hiw-tag">
            <span className="hiw-tag-line" />
            <span className="hiw-tag-text">HOW SCRAPBID WORKS</span>
            <span className="hiw-tag-line" />
          </div>
          <p className="hiw-subtitle">
            Sellers list their scrap, verified buyers bid live, and the best bid wins — pickup, weighment
            and payment are tracked in one place.
          </p>
        </div>

        {/* ── Interactive Workflow Diagram Canvas ── */}
        <div
          className="hiw-diagram-scroll"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
        >
          <div className="hiw-diagram-canvas">
            {/* Ambient Perspective Grid Background */}
            <div className="hiw-grid-bg" aria-hidden="true" />

            {/* 6-Column Diagram Grid Layout */}
            <div className="hiw-grid-layout">
              {/* Horizontal Connecting Flow Tracks with Progress Beams */}
              <div className="hiw-track-wrapper hiw-track-top" aria-hidden="true">
                <div className="hiw-track-line" />
                <div
                  className="hiw-track-fill seller-fill"
                  style={{ width: flowState.sellerTrackPct }}
                />
              </div>

              <div className="hiw-track-wrapper hiw-track-bottom" aria-hidden="true">
                <div className="hiw-track-line" />
                <div
                  className="hiw-track-fill buyer-fill"
                  style={{ width: flowState.buyerTrackPct }}
                />
              </div>

              {/* ── ROW 1: SCRAP SELLER ── */}
              {/* Lead Card */}
              <div className="hiw-lead-card hiw-lead-seller">
                <div className="hiw-lead-icon-wrap">
                  <Handshake size={24} />
                </div>
                <h3 className="hiw-lead-title">SCRAP SELLER</h3>
                <p className="hiw-lead-subtitle">List. Get Bids. Get Paid.</p>
              </div>

              {/* 5 Seller Steps */}
              {SELLER_STEPS.map((step) => {
                const isLit = flowState.sellerLit.includes(step.id)
                const isCurrent = flowState.activeSeller === step.id

                return (
                  <div
                    key={step.id}
                    className={`hiw-step-card hiw-step-seller ${isLit ? 'lit-green' : ''} ${isCurrent ? 'is-current' : ''}`}
                    style={{ gridColumn: `${step.col} / ${step.col + 1}`, gridRow: 1 }}
                    onClick={() => {
                      if (step.id === 's-1') setStepIndex(1)
                      if (step.id === 's-2') setStepIndex(2)
                      if (step.id === 's-3') setStepIndex(8)
                      if (step.id === 's-4') setStepIndex(9)
                      if (step.id === 's-5') setStepIndex(11)
                    }}
                    title={`Click to inspect ${step.title}`}
                  >
                    <div className="hiw-number-badge hiw-seller-num">{step.number}</div>
                    <div className="hiw-icon-wrap">{step.icon}</div>
                    <h4 className="hiw-step-title">{step.title}</h4>
                    <p className="hiw-step-desc">{step.desc}</p>
                  </div>
                )
              })}

              {/* ── ROW 2: CENTRAL MARKETPLACE HUB (Directly under Step 03) ── */}
              <div className="hiw-center-bridge">
                {/* Vertical connecting track through the bridge */}
                <div className="hiw-v-track" />

                {/* Top branch badge */}
                <div className={`hiw-flow-badge hiw-flow-seller ${stepIndex === 3 ? 'pulse-badge' : ''}`}>
                  <ArrowDown size={12} />
                  <span>Scrap Listed by Sellers</span>
                </div>

                {/* 3D Central ScrapBid Marketplace Hub */}
                <div
                  className={`hiw-market-hub ${flowState.bubble ? 'hub-active' : ''}`}
                  onClick={() => setStepIndex(3)}
                  title="ScrapBid Central Marketplace Hub"
                >
                  <div className="hiw-radar-ring ring-1" aria-hidden="true" />
                  <div className="hiw-radar-ring ring-2" aria-hidden="true" />

                  <div className="hiw-market-pill">
                    <div className="hiw-market-brand">
                      <span>SCRAP</span>
                      <Recycle size={18} className="hiw-market-recycle" />
                      <span>BID</span>
                    </div>
                    <div className="hiw-market-sub">MARKETPLACE</div>
                  </div>
                </div>

                {/* Bottom branch badge */}
                <div className={`hiw-flow-badge hiw-flow-buyer ${stepIndex === 7 ? 'pulse-badge' : ''}`}>
                  <ArrowDown size={12} />
                  <span>Scrap Bought by Verified Buyers</span>
                </div>

                {/* Traveling Bubble Particle (Animated down or up between Step 3 cards) */}
                {flowState.bubble === 'down' && (
                  <div className="hiw-bubble bubble-down">
                    <div className="hiw-bubble-core" />
                    <div className="hiw-bubble-halo" />
                  </div>
                )}
                {flowState.bubble === 'up' && (
                  <div className="hiw-bubble bubble-up">
                    <div className="hiw-bubble-core" />
                    <div className="hiw-bubble-halo" />
                  </div>
                )}
              </div>

              {/* ── ROW 3: SCRAP BUYER ── */}
              {/* Lead Card */}
              <div className="hiw-lead-card hiw-lead-buyer">
                <div className="hiw-lead-icon-wrap">
                  <UserCheck size={24} />
                </div>
                <h3 className="hiw-lead-title">SCRAP BUYER</h3>
                <p className="hiw-lead-subtitle">Browse. Bid. Buy with Confidence.</p>
              </div>

              {/* 5 Buyer Steps */}
              {BUYER_STEPS.map((step) => {
                const isLit = flowState.buyerLit.includes(step.id)
                const isCurrent = flowState.activeBuyer === step.id

                return (
                  <div
                    key={step.id}
                    className={`hiw-step-card hiw-step-buyer ${isLit ? 'lit-blue' : ''} ${isCurrent ? 'is-current' : ''}`}
                    style={{ gridColumn: `${step.col} / ${step.col + 1}`, gridRow: 3 }}
                    onClick={() => {
                      if (step.id === 'b-1') setStepIndex(4)
                      if (step.id === 'b-2') setStepIndex(5)
                      if (step.id === 'b-3') setStepIndex(6)
                      if (step.id === 'b-4') setStepIndex(9)
                      if (step.id === 'b-5') setStepIndex(10)
                    }}
                    title={`Click to inspect ${step.title}`}
                  >
                    <div className="hiw-number-badge hiw-buyer-num">{step.number}</div>
                    <div className="hiw-icon-wrap">{step.icon}</div>
                    <h4 className="hiw-step-title">{step.title}</h4>
                    <p className="hiw-step-desc">{step.desc}</p>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* ── Interactive Progress & Narrative Controller Bar ── */}
        <div className="hiw-controller-bar">
          <div className="hiw-controller-left">
            <button
              type="button"
              className="hiw-ctrl-btn"
              onClick={() => setIsPaused(!isPaused)}
              title={isPaused ? 'Resume auto-flow' : 'Pause flow'}
            >
              {isPaused ? <Play size={15} /> : <Pause size={15} />}
              <span>{isPaused ? 'Play' : 'Pause'}</span>
            </button>
            <button
              type="button"
              className="hiw-ctrl-btn"
              onClick={handleReplay}
              title="Restart from Step 1"
            >
              <RotateCcw size={15} />
              <span>Restart</span>
            </button>
          </div>

          <div className="hiw-controller-story">
            <span className={`hiw-story-tag ${story.role}`}>{story.tag}</span>
            <span className="hiw-story-title">{story.title}:</span>
            <span className="hiw-story-desc">{story.text}</span>
          </div>

          <div className="hiw-controller-dots">
            {Array.from({ length: 11 }, (_, i) => i + 1).map((idx) => (
              <button
                key={idx}
                type="button"
                className={`hiw-dot-btn ${stepIndex === idx ? 'active' : stepIndex > idx ? 'passed' : ''}`}
                onClick={() => setStepIndex(idx)}
                title={`Jump to step ${idx}`}
              />
            ))}
          </div>
        </div>

        {/* ── Bottom Tagline ── */}
        <div className="hiw-bottom-tagline">
          <span className="hiw-tagline-text">
            CONNECTING SCRAP SELLERS &amp; BUYERS FOR A CLEANER TOMORROW
          </span>
        </div>
      </div>
    </section>
  )
}
