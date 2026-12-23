'use client';

import React, { useEffect, useState } from 'react';

interface GamePopularity {
  name: string;
  sessions: number;
  games: number;
  cash: number;
}

interface ClubRanking {
  id: string;
  name: string;
  city: string;
  tablesCount: number;
  usersCount: number;
  totalGames: number;
  totalCash: number;
}

interface PeakHour {
  hour: number;
  displayHour: string;
  count: number;
}

const rupees = (value: number) => 'Rs ' + value.toLocaleString('en-US');

export default function UsageAnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [gamePopularity, setGamePopularity] = useState<GamePopularity[]>([]);
  const [clubRankings, setClubRankings] = useState<ClubRanking[]>([]);
  const [peakHours, setPeakHours] = useState<PeakHour[]>([]);

  useEffect(() => {
    fetch('/api/admin/analytics')
      .then(res => res.json())
      .then(data => {
        if (data.error) setLoadError(true);
        else {
          // The API names this list gameTypePopularity.
          setGamePopularity(data.gameTypePopularity || data.gamePopularity || []);
          setClubRankings(data.clubRankings || []);
          setPeakHours(data.peakHours || []);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching analytics:', err);
        setLoadError(true);
        setLoading(false);
      });
  }, []);

  const totalGames = gamePopularity.reduce((sum, game) => sum + game.games, 0);
  const busiest = Math.max(1, ...peakHours.map(hour => hour.count));

  return (
    <>
      <header className="owner-heading">
        <div><h1>Usage analytics</h1><p>Which games are played, when clubs are busiest and which clubs earn the most.</p></div>
      </header>

      {loading ? (
        <section className="owner-card"><p className="owner-empty" role="status">Loading usage figures…</p></section>
      ) : loadError ? (
        <section className="owner-card"><div className="owner-empty" role="alert"><p>The usage figures could not be loaded.</p></div></section>
      ) : (
        <>
          <div className="admin-grid-wide">
            <section className="owner-card" aria-labelledby="an-games">
              <div className="owner-card-heading"><h2 id="an-games">Game types</h2><span>{totalGames.toLocaleString('en-US')} {totalGames === 1 ? 'game' : 'games'}</span></div>
              {gamePopularity.length > 0 ? (
                <ul className="admin-bars" aria-label="Share of games by type">
                  {gamePopularity.map(game => {
                    const percentage = Math.round((game.games / (totalGames || 1)) * 100);
                    return (
                      <li key={game.name} title={`${game.sessions} sessions, ${rupees(game.cash)} cash`}>
                        <span title={game.name}>{game.name}</span>
                        <span className="admin-track">{percentage > 0 && <i style={{ width: percentage + '%' }} />}</span>
                        <span>{percentage}%</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="owner-empty">No games have been recorded yet.</p>
              )}
            </section>

            <section className="owner-card" aria-labelledby="an-peak">
              <div className="owner-card-heading"><h2 id="an-peak">Busiest hours</h2><span>Days each hour was the peak</span></div>
              {peakHours.length > 0 ? (
                <ul className="admin-hours" aria-label="Busiest hours">
                  {peakHours.map(hour => (
                    <li key={hour.hour}>
                      <b>{hour.count}</b>
                      {hour.count > 0 && <i style={{ height: Math.max(4, Math.round((hour.count / busiest) * 140)) + 'px' }} />}
                      <span>{hour.displayHour}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="owner-empty">No busy hours have been recorded yet.</p>
              )}
            </section>
          </div>

          <section className="owner-card owner-club-summary" aria-labelledby="an-clubs">
            <div className="owner-card-heading"><h2 id="an-clubs">Clubs by cash taken</h2><span>{clubRankings.length} {clubRankings.length === 1 ? 'club' : 'clubs'}</span></div>
            {clubRankings.length > 0 ? (
              <div className="owner-table-scroll">
                <table className="owner-table admin-clubs">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Club</th>
                      <th>City</th>
                      <th className="owner-align-end">Tables</th>
                      <th className="owner-align-end">Games played</th>
                      <th className="owner-align-end">Cash taken</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clubRankings.map((club, index) => (
                      <tr key={club.id}>
                        <td>#{index + 1}</td>
                        <td><strong>{club.name}</strong></td>
                        <td>{club.city || 'Not set'}</td>
                        <td className="owner-align-end">{club.tablesCount}</td>
                        <td className="owner-align-end">{club.totalGames.toLocaleString('en-US')}</td>
                        <td className="owner-align-end">{rupees(club.totalCash)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="owner-empty">No clubs yet, so there is nothing to rank.</p>
            )}
          </section>
        </>
      )}
    </>
  );
}
