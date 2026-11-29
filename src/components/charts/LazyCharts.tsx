import React from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Legend
} from "recharts";

/*
 * Recharts bu modülde tutulur ve App.tsx içinde React.lazy ile yüklenir.
 * Böylece tanıtım sayfası (landing) ve giriş ekranı recharts paketini (~380 KB) indirmez;
 * grafik yalnızca bir grafik gösterildiğinde getirilir.
 */

export type ChartRow = object;

export const MeasurementLineChart: React.FC<{ data: ChartRow[] }> = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <LineChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="date" tick={{ fontSize: 12 }} />
      <YAxis
        yAxisId="weight"
        orientation="left"
        tick={{ fontSize: 12 }}
        label={{ value: "kg", angle: -90, position: "insideLeft", fontSize: 12 }}
      />
      <YAxis
        yAxisId="fat"
        orientation="right"
        tick={{ fontSize: 12 }}
        domain={["auto", "auto"]}
        label={{ value: "% yağ", angle: 90, position: "insideRight", fontSize: 12 }}
      />
      <Tooltip
        labelFormatter={(_, payload) =>
          payload && payload.length > 0 ? String(payload[0]?.payload?.fullDate ?? "") : ""
        }
      />
      <Legend />
      <Line
        yAxisId="weight"
        type="monotone"
        dataKey="weightKg"
        name="Kilo (kg)"
        stroke="#059669"
        strokeWidth={2}
        dot={{ r: 3 }}
        activeDot={{ r: 5 }}
      />
      <Line
        yAxisId="fat"
        type="monotone"
        dataKey="bodyFatPercentage"
        name="Yağ (%)"
        stroke="#f59e0b"
        strokeWidth={2}
        dot={{ r: 3 }}
        activeDot={{ r: 5 }}
      />
    </LineChart>
  </ResponsiveContainer>
);

export const StepsBarChart: React.FC<{ data: ChartRow[] }> = ({ data }) => (
  <ResponsiveContainer>
    <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
      <CartesianGrid strokeDasharray="3 3" vertical={false} />
      <XAxis dataKey="day" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
      <YAxis tick={{ fontSize: 11 }} />
      <Tooltip formatter={(value: number) => [`${value.toLocaleString("tr-TR")} adım`, "Adım"]} />
      <Bar dataKey="adim" fill="#059669" radius={[4, 4, 0, 0]} />
    </BarChart>
  </ResponsiveContainer>
);

export const AdherenceLineChart: React.FC<{ data: ChartRow[] }> = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <LineChart data={data}>
      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
      <XAxis dataKey="day" tick={{ fontSize: 12 }} />
      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
      <Tooltip formatter={(value) => [`%${value}`, "Uyum"]} />
      <Line type="monotone" dataKey="value" stroke="#059669" strokeWidth={2.5} dot={{ r: 3, fill: "#059669" }} />
    </LineChart>
  </ResponsiveContainer>
);

export const MealsBarChart: React.FC<{ data: ChartRow[] }> = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <BarChart data={data}>
      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
      <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-12} dy={8} height={52} />
      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
      <Tooltip formatter={(value) => [`%${value}`, "Tamamlanan"]} />
      <Bar dataKey="done" fill="#10b981" radius={[8, 8, 0, 0]} />
    </BarChart>
  </ResponsiveContainer>
);
