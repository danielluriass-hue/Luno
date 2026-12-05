import { useState, useEffect, useCallback, Fragment, useRef } from 'react'
import { supabase } from '../lib/supabase'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import * as XLSX from 'xlsx'

// UID se pasa como prop desde App → ContabilidadPage → ContabilidadCompleta

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

const Q = (n) => {
  if (n === undefined || n === null || n === '') return '–'
  return `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const Qp = (n) => `Q ${Number(n||0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// ── Reportes imprimibles con formato formal (mismo estilo que los libros SAT) ──
// Negativos entre paréntesis, convención contable.
const fmtCont = (v) => {
  const n = Number(v||0)
  const s = Math.abs(n).toLocaleString('es-GT', { minimumFractionDigits:2, maximumFractionDigits:2 })
  return n < 0 ? `(${s})` : s
}
const escHTML = (t) => String(t ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
const fechaCorta = (d) => d ? d.split('-').reverse().join('/') : ''
// "Del 1 al 31 de octubre de 2026" o "Del 1 de enero al 31 de diciembre de 2026"
const periodoFormal = (ano, mes) => mes
  ? `Del 1 al ${new Date(ano, mes, 0).getDate()} de ${MESES[mes-1].toLowerCase()} de ${ano}`
  : `Del 1 de enero al 31 de diciembre de ${ano}`

const abrirReporteFormal = ({ titulo, periodo, empresa, contenido, css = '', firmas = false }) => {
  const w = window.open('', '_blank')
  if (!w) return
  w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>${escHTML(titulo)} — ${escHTML(periodo)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:9pt;color:#000;padding:14mm 18mm}
  .toolbar{position:fixed;top:10px;right:10px;display:flex;gap:8px;z-index:999}
  .toolbar button{padding:7px 14px;border:none;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer}
  .btn-print{background:#1a56db;color:#fff}
  .btn-close{background:#e5e7eb;color:#333}
  .enc{text-align:center;margin-bottom:14px;line-height:1.45}
  .enc .emp{font-size:11pt;font-weight:bold;text-transform:uppercase}
  .enc h1{font-size:11pt;font-weight:bold;text-transform:uppercase;margin-top:2px}
  .enc .per{font-size:9pt}
  .enc .exp{font-size:8pt;color:#444}
  table{border-collapse:collapse;width:100%}
  th{background:#e8e8e8;font-weight:bold;font-size:8pt;padding:4px 6px;border:1px solid #666;text-align:center}
  td{font-size:8pt;padding:3px 6px;border:1px solid #ccc;vertical-align:top}
  td.r{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  td.c{text-align:center;white-space:nowrap}
  tr.sec td{background:#e8e8e8;font-weight:bold;border:1px solid #666}
  tr.tot td{font-weight:bold;background:#f0f0f0;border:1px solid #666}
  tr.sp td{border:none;height:8px;padding:0}
  tr.final td{font-weight:bold;background:#e8e8e8;border:1px solid #666;border-top:2px solid #000;border-bottom:3px double #000;padding:5px 6px}
  tbody tr{page-break-inside:avoid}
  .firmas{display:flex;justify-content:space-around;margin-top:70px}
  .firmas div{width:38%;border-top:1px solid #000;text-align:center;padding-top:4px;font-size:8.5pt}
  .gen{margin-top:18px;font-size:7pt;color:#666;text-align:right}
  ${css}
  @media print{.toolbar{display:none}@page{size:letter portrait;margin:12mm}body{padding:0}}
</style></head><body>
<div class="toolbar">
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
  <button class="btn-close" onclick="window.close()">✕ Cerrar</button>
</div>
<div class="enc">
  ${empresa ? `<div class="emp">${escHTML(empresa)}</div>` : ''}
  <h1>${escHTML(titulo)}</h1>
  <div class="per">${escHTML(periodo)}</div>
  <div class="exp">(Cifras expresadas en Quetzales)</div>
</div>
${contenido}
${firmas ? '<div class="firmas"><div>Contador</div><div>Propietario / Representante Legal</div></div>' : ''}
<div class="gen">Generado: ${new Date().toLocaleDateString('es-GT', { day:'2-digit', month:'2-digit', year:'numeric' })}</div>
</body></html>`)
  w.document.close()
}

const initPDF = (titulo, subtitulo = '', empresa = '') => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' })
  const fecha = new Date().toLocaleDateString('es-GT', { day:'2-digit', month:'2-digit', year:'numeric' })
  // Franja superior oscura
  doc.setFillColor(22, 31, 48)
  doc.rect(0, 0, 216, 20, 'F')
  // Nombre empresa (izquierda)
  if (empresa) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255,255,255)
    doc.text(empresa.toUpperCase(), 14, 8)
  }
  // Fecha generado (derecha)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(160,172,190)
  doc.text(`Generado: ${fecha}`, 202, 8, { align:'right' })
  // Título del documento
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(22,31,48)
  doc.text(titulo, 14, 32)
  // Subtítulo / período
  if (subtitulo) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(100,116,139)
    doc.text(subtitulo, 14, 39)
  }
  // Línea divisora
  doc.setDrawColor(203,213,225); doc.setLineWidth(0.4)
  doc.line(14, 43, 202, 43)
  doc.setTextColor(15,23,42)
  return doc
}

// Estilos de tabla profesionales reutilizables
const tblHead  = { fillColor:[30,41,59],  textColor:[255,255,255], fontStyle:'bold', fontSize:9,   cellPadding:{ top:4, bottom:4, left:6, right:6 } }
const tblGroup = { fillColor:[71,85,105], textColor:[255,255,255], fontStyle:'bold', fontSize:8,   cellPadding:{ top:3, bottom:3, left:8, right:6 } }
const tblSec   = { fillColor:[241,245,249], textColor:[15,23,42], fontStyle:'bold', fontSize:9.5, cellPadding:{ top:5, bottom:5, left:8, right:6 } }
const tblBody  = { fontSize:8.5, textColor:[15,23,42], cellPadding:{ top:3, bottom:3, left:6, right:6 } }
const tblAlt   = { fillColor:[248,250,252] }
const tblFoot  = { fillColor:[241,245,249], textColor:[15,23,42], fontStyle:'bold', fontSize:8.5 }
const tblTotal = { fillColor:[226,232,240], textColor:[15,23,42], fontStyle:'bold', fontSize:9 }

const CATALOGO_BASE = [
  // 11XX — Activo Corriente
  { codigo:'1100', nombre:'Caja y Bancos',                                    tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1101', nombre:'Caja General',                                     tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1102', nombre:'Banco Industrial',                                 tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1103', nombre:'Banrural',                                         tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1104', nombre:'G&T Continental',                                  tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1120', nombre:'Clientes',                                         tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1121', nombre:'Clientes Nacionales',                              tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1122', nombre:'Clientes Relacionados',                            tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1130', nombre:'IVA Crédito Fiscal',                               tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1140', nombre:'Retenciones IVA por Acreditar',                    tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1150', nombre:'ISR Retenido por Acreditar',                       tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1160', nombre:'Anticipos a Proveedores',                          tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  { codigo:'1170', nombre:'Otras Cuentas por Cobrar',                         tipo:'ACTIVO',  subtipo:'Activo Corriente' },
  // 12XX — Activo No Corriente
  { codigo:'1200', nombre:'Vehículos de Transporte',                          tipo:'ACTIVO',  subtipo:'Activo No Corriente' },
  { codigo:'1210', nombre:'Depreciación Acumulada Vehículos',                 tipo:'ACTIVO',  subtipo:'Activo No Corriente' },
  { codigo:'1220', nombre:'Herramientas y Equipo',                            tipo:'ACTIVO',  subtipo:'Activo No Corriente' },
  { codigo:'1230', nombre:'Equipo de Computación',                            tipo:'ACTIVO',  subtipo:'Activo No Corriente' },
  { codigo:'1240', nombre:'Mobiliario y Equipo',                              tipo:'ACTIVO',  subtipo:'Activo No Corriente' },
  { codigo:'1250', nombre:'Depreciación Acumulada Mobiliario y Equipo',       tipo:'ACTIVO',  subtipo:'Activo No Corriente' },
  // 21XX — Pasivo Corriente
  { codigo:'2100', nombre:'Proveedores',                                      tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2110', nombre:'IVA Débito Fiscal',                                tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2120', nombre:'IVA por Pagar',                                    tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2130', nombre:'Retenciones por Pagar',                            tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2131', nombre:'ISR Empleados por Pagar',                          tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2132', nombre:'ISR Proveedores por Pagar',                        tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2133', nombre:'IVA Retenido por Pagar',                           tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2140', nombre:'Préstamos Bancarios Corto Plazo',                  tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2150', nombre:'IGSS por Pagar',                                   tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2160', nombre:'Cuotas Laborales por Pagar',                       tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2170', nombre:'Aguinaldo por Pagar',                              tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2180', nombre:'Bono 14 por Pagar',                                tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  { codigo:'2190', nombre:'Vacaciones por Pagar',                             tipo:'PASIVO',  subtipo:'Pasivo Corriente' },
  // 22XX — Pasivo Largo Plazo
  { codigo:'2200', nombre:'Préstamos Bancarios Largo Plazo',                  tipo:'PASIVO',  subtipo:'Pasivo No Corriente' },
  { codigo:'2210', nombre:'Obligaciones Financieras Largo Plazo',             tipo:'PASIVO',  subtipo:'Pasivo No Corriente' },
  { codigo:'2230', nombre:'ISR Trimestral por Pagar',                        tipo:'PASIVO',  subtipo:'Pasivo No Corriente' },
  // 3XXX — Capital
  { codigo:'3100', nombre:'Capital Social',                                   tipo:'CAPITAL', subtipo:'' },
  { codigo:'3200', nombre:'Utilidades Retenidas',                             tipo:'CAPITAL', subtipo:'' },
  { codigo:'3300', nombre:'Utilidad del Ejercicio',                           tipo:'CAPITAL', subtipo:'' },
  // 41XX — Ingresos Operación Principal
  { codigo:'4100', nombre:'Ingresos por Servicios de Transporte',             tipo:'INGRESO', subtipo:'' },
  { codigo:'4101', nombre:'Transporte de Personal',                           tipo:'INGRESO', subtipo:'' },
  { codigo:'4102', nombre:'Transporte Empresarial',                           tipo:'INGRESO', subtipo:'' },
  { codigo:'4103', nombre:'Transporte Especial',                              tipo:'INGRESO', subtipo:'' },
  { codigo:'4104', nombre:'Transporte Eventual',                              tipo:'INGRESO', subtipo:'' },
  // 42XX — Otros Ingresos
  { codigo:'4200', nombre:'Otros Ingresos',                                   tipo:'INGRESO', subtipo:'' },
  { codigo:'4201', nombre:'Venta de Activos',                                 tipo:'INGRESO', subtipo:'' },
  { codigo:'4202', nombre:'Ingresos Financieros',                             tipo:'INGRESO', subtipo:'' },
  { codigo:'4203', nombre:'Otros Ingresos Varios',                            tipo:'INGRESO', subtipo:'' },
  // 51XX — Costos Operación de Transporte
  { codigo:'5100', nombre:'Combustible',                                      tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5110', nombre:'Lubricantes',                                      tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5120', nombre:'Mantenimiento de Vehículos',                       tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5130', nombre:'Repuestos y Accesorios',                           tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5140', nombre:'Peajes',                                           tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5150', nombre:'Parqueos',                                         tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5160', nombre:'Lavado y Limpieza de Vehículos',                   tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5170', nombre:'Seguros de Vehículos',                             tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5171', nombre:'GPS Vehículos',                                    tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5172', nombre:'Rastreo Satelital',                                tipo:'GASTO',   subtipo:'Operación de Transporte' },
  { codigo:'5180', nombre:'Impuesto a la Distribución del Petróleo (IDP)',    tipo:'GASTO',   subtipo:'Operación de Transporte' },
  // 52XX — Personal
  { codigo:'5200', nombre:'Sueldos y Salarios',                               tipo:'GASTO',   subtipo:'Personal' },
  { codigo:'5210', nombre:'Bonificación Incentivo',                           tipo:'GASTO',   subtipo:'Personal' },
  { codigo:'5220', nombre:'Aguinaldo',                                        tipo:'GASTO',   subtipo:'Personal' },
  { codigo:'5230', nombre:'Bono 14',                                          tipo:'GASTO',   subtipo:'Personal' },
  { codigo:'5240', nombre:'Vacaciones',                                       tipo:'GASTO',   subtipo:'Personal' },
  { codigo:'5250', nombre:'IGSS Patronal',                                    tipo:'GASTO',   subtipo:'Personal' },
  { codigo:'5260', nombre:'Indemnizaciones',                                  tipo:'GASTO',   subtipo:'Personal' },
  { codigo:'5270', nombre:'Capacitación',                                     tipo:'GASTO',   subtipo:'Personal' },
  // 53XX — Administración
  { codigo:'5300', nombre:'Servicios Profesionales',                          tipo:'GASTO',   subtipo:'Administración' },
  { codigo:'5310', nombre:'Honorarios Contables',                             tipo:'GASTO',   subtipo:'Administración' },
  { codigo:'5320', nombre:'Telefonía e Internet',                             tipo:'GASTO',   subtipo:'Administración' },
  { codigo:'5330', nombre:'Energía Eléctrica',                                tipo:'GASTO',   subtipo:'Administración' },
  { codigo:'5340', nombre:'Agua',                                             tipo:'GASTO',   subtipo:'Administración' },
  { codigo:'5350', nombre:'Papelería y Útiles',                               tipo:'GASTO',   subtipo:'Administración' },
  { codigo:'5360', nombre:'Arrendamientos',                                   tipo:'GASTO',   subtipo:'Administración' },
  { codigo:'5370', nombre:'Gastos Bancarios',                                 tipo:'GASTO',   subtipo:'Administración' },
  { codigo:'5380', nombre:'Gastos Generales',                                 tipo:'GASTO',   subtipo:'Administración' },
  { codigo:'5390', nombre:'Gastos de Representación',                         tipo:'GASTO',   subtipo:'Administración' },
  // 54XX — Depreciaciones
  { codigo:'5400', nombre:'Depreciación Vehículos',                           tipo:'GASTO',   subtipo:'Depreciaciones' },
  { codigo:'5410', nombre:'Depreciación Equipo de Computación',               tipo:'GASTO',   subtipo:'Depreciaciones' },
  { codigo:'5420', nombre:'Depreciación Mobiliario y Equipo',                 tipo:'GASTO',   subtipo:'Depreciaciones' },
  // 55XX — Impuestos
  { codigo:'5500', nombre:'ISR Trimestral',                                   tipo:'GASTO',   subtipo:'Impuestos' },
  { codigo:'5510', nombre:'Impuesto Único Sobre Inmuebles',                   tipo:'GASTO',   subtipo:'Impuestos' },
  { codigo:'5520', nombre:'Multas y Recargos No Deducibles',                  tipo:'GASTO',   subtipo:'Impuestos' },
]

// ── UI HELPERS ───────────────────────────────────────────────────────────────

const inp = () => ({
  padding:'8px 12px', borderRadius:'8px', border:'1px solid var(--border)',
  background:'var(--inner-bg)', color:'var(--text-1)', fontSize:'13px',
  outline:'none', width:'100%', boxSizing:'border-box',
})
const btn = (v = 'primary') => ({
  padding:'8px 16px', borderRadius:'9px', border:'none', fontSize:'13px',
  fontWeight:'600', cursor:'pointer', transition:'opacity 0.12s',
  background: v === 'primary' ? 'var(--accent)' : v === 'danger' ? '#ef4444' : 'var(--inner-bg)',
  color: v === 'secondary' ? 'var(--text-1)' : '#fff',
})
const btnSm = (v) => ({
  padding:'4px 10px', borderRadius:'7px', border:'none', fontSize:'11px',
  fontWeight:'500', cursor:'pointer',
  background: v === 'danger' ? '#fee2e2' : v === 'warn' ? '#fef9c3' : 'var(--inner-bg)',
  color: v === 'danger' ? '#dc2626' : v === 'warn' ? '#ca8a04' : 'var(--text-1)',
})
const th = () => ({ padding:'7px 10px', textAlign:'left', fontSize:'11px', color:'var(--text-muted)', fontWeight:'600' })

function Modal({ title, children, onClose, wide }) {
  return (
    <div onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.65)', zIndex:400,
        display:'flex', alignItems:'center', justifyContent:'center', padding:'20px' }}>
      <div style={{ background:'var(--card-bg)', borderRadius:'16px', padding:'24px',
        width:'100%', maxWidth: wide ? '740px' : '480px', maxHeight:'90vh', overflowY:'auto' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'20px' }}>
          <span style={{ fontSize:'16px', fontWeight:'700', color:'var(--text-1)' }}>{title}</span>
          <button onClick={onClose} style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:'22px', lineHeight:1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:'5px' }}>
      <label style={{ fontSize:'12px', fontWeight:'500', color:'var(--text-muted)' }}>{label}</label>
      {children}
    </div>
  )
}

function TipoBadge({ tipo, estado }) {
  if (estado === 'ANULADO') return <span style={{ fontSize:'10px', fontWeight:'600', padding:'2px 7px', borderRadius:'20px', background:'#fee2e220', color:'#dc2626' }}>Anulado</span>
  const map = { VENTA:['#dcfce720','#16a34a'], COMPRA:['#dbeafe20','#2563eb'], GENERAL:['var(--inner-bg)','var(--text-muted)'] }
  const [bg, color] = map[tipo] || map.GENERAL
  return <span style={{ fontSize:'10px', fontWeight:'600', padding:'2px 7px', borderRadius:'20px', background:bg, color }}>{tipo}</span>
}

// ── MÓDULO 1: CATÁLOGO ───────────────────────────────────────────────────────

const TIPO_RANGO = {
  ACTIVO:  { min: 1000, max: 1999 },
  PASIVO:  { min: 2000, max: 2999 },
  CAPITAL: { min: 3000, max: 3999 },
  INGRESO: { min: 4000, max: 4999 },
  GASTO:   { min: 5000, max: 5999 },
}
const SUBTIPO_OPCIONES = {
  ACTIVO:  ['Activo Corriente', 'Activo No Corriente'],
  PASIVO:  ['Pasivo Corriente', 'Pasivo No Corriente'],
  CAPITAL: ['Capital', 'Reservas', 'Resultados Acumulados'],
  INGRESO: ['Ingresos Operacionales', 'Otros Ingresos'],
  GASTO:   ['Gastos Operacionales', 'Otros Gastos'],
}
// Checkbox custom acorde al tema
function CkBox({ checked, indeterminate, onChange, onClick }) {
  return (
    <div
      onClick={onClick || onChange}
      style={{
        width:'17px', height:'17px', borderRadius:'5px', flexShrink:0,
        border: checked || indeterminate ? 'none' : '1.5px solid var(--border-card)',
        background: checked ? 'var(--accent)' : indeterminate ? 'var(--accent)' : 'var(--inner-bg)',
        display:'flex', alignItems:'center', justifyContent:'center',
        cursor:'pointer', transition:'all 0.15s', userSelect:'none',
      }}
    >
      {checked && (
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
          <polyline points="2,6 5,9 10,3" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      )}
      {indeterminate && !checked && (
        <div style={{ width:'8px', height:'2px', background:'#fff', borderRadius:'1px' }} />
      )}
    </div>
  )
}

function sugerirCodigo(tipo, cuentas) {
  const { min, max } = TIPO_RANGO[tipo]
  const nums = cuentas
    .filter(c => c.tipo === tipo)
    .map(c => parseInt(c.codigo))
    .filter(n => !isNaN(n) && n >= min && n <= max)
    .sort((a, b) => a - b)
  if (nums.length === 0) return String(min + 100)
  const siguiente = nums[nums.length - 1] + 10
  return String(siguiente <= max ? siguiente : min + 100)
}

function CatalogTab({ cuentas, onReload, userId, empresaId }) {
  const [modal, setModal]           = useState(null)
  const [form, setForm]             = useState({ codigo:'', nombre:'', tipo:'ACTIVO', subtipo:'' })
  const [saving, setSaving]         = useState(false)
  const [seleccionados, setSelec]   = useState(new Set())
  const [confirmBulk, setConfirmBulk] = useState(false)

  const openNew  = () => {
    const tipo = 'ACTIVO'
    setForm({ codigo: '', nombre:'', tipo, subtipo:'' })
    setModal({ mode:'new' })
  }
  const openEdit = (c) => { setForm({ codigo:c.codigo, nombre:c.nombre, tipo:c.tipo, subtipo:c.subtipo||'' }); setModal({ mode:'edit', cuenta:c }) }

  const handleTipoChange = (nuevoTipo) => {
    setForm(f => ({ ...f, tipo: nuevoTipo, codigo: '', subtipo: '' }))
  }

  const handleSave = async (e) => {
    e.preventDefault(); setSaving(true)
    try {
      if (modal.mode === 'new') await supabase.from('conta_cuentas').insert({ ...form, user_id:userId, empresa_id:empresaId })
      else await supabase.from('conta_cuentas').update(form).eq('id', modal.cuenta.id)
      setModal(null); onReload()
    } finally { setSaving(false) }
  }

  const handleToggle = async (c) => { await supabase.from('conta_cuentas').update({ activa:!c.activa }).eq('id',c.id); onReload() }
  const handleDelete = async (c) => {
    if (!confirm(`¿Eliminar "${c.codigo} - ${c.nombre}"?`)) return
    await supabase.from('conta_cuentas').delete().eq('id',c.id); onReload()
  }
  const handleCargarBase = async () => {
    if (!confirm('¿Agregar las cuentas del catálogo base que no existan?')) return
    const { data: existing } = await supabase.from('conta_cuentas').select('codigo').eq('empresa_id', empresaId)
    const existentes = new Set((existing||[]).map(c => c.codigo))
    const nuevas = CATALOGO_BASE.filter(c => !existentes.has(c.codigo)).map(c => ({ ...c, user_id:userId, empresa_id:empresaId }))
    if (nuevas.length > 0) await supabase.from('conta_cuentas').insert(nuevas)
    onReload()
  }

  // ── Selección múltiple ──
  const toggleSelec = (id) => setSelec(prev => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })
  const todosIds    = cuentas.map(c => c.id)
  const todosMarcados = todosIds.length > 0 && todosIds.every(id => seleccionados.has(id))
  const algunosMarcados = seleccionados.size > 0 && !todosMarcados
  const toggleTodos = () => setSelec(todosMarcados ? new Set() : new Set(todosIds))

  const handleBulkDelete = async () => {
    const ids = [...seleccionados]
    const { error } = await supabase.from('conta_cuentas').delete().in('id', ids)
    if (error) {
      if (error.message?.includes('foreign key') || error.code === '23503') {
        alert('Algunas cuentas tienen movimientos registrados y no se pueden eliminar. Elimina primero los asientos que las usan.')
      } else {
        alert('Error al eliminar: ' + error.message)
      }
      setConfirmBulk(false)
      return
    }
    setSelec(new Set()); setConfirmBulk(false); onReload()
  }

  const TIPO_COLORS = { ACTIVO:'#16a34a', PASIVO:'#dc2626', CAPITAL:'#7c3aed', INGRESO:'#0284c7', GASTO:'#ea580c' }
  const grupos = ['ACTIVO','PASIVO','CAPITAL','INGRESO','GASTO']
  const prefijos = { ACTIVO:'1xxx', PASIVO:'2xxx', CAPITAL:'3xxx', INGRESO:'4xxx', GASTO:'5xxx' }

  return (
    <div>
      {/* ── Barra de acciones ── */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'20px', flexWrap:'wrap', gap:'8px' }}>
        <div style={{ display:'flex', alignItems:'center', gap:'10px' }}>
          {/* Checkbox "todos" custom */}
          <CkBox checked={todosMarcados} indeterminate={algunosMarcados} onChange={toggleTodos} />
          <span style={{ fontSize:'12px', color:'var(--text-muted)', userSelect:'none' }}>
            {seleccionados.size > 0 ? `${seleccionados.size} seleccionada${seleccionados.size > 1 ? 's' : ''}` : `${cuentas.length} cuentas`}
          </span>
          {seleccionados.size > 0 && (
            <button onClick={() => setConfirmBulk(true)}
              style={{ display:'flex', alignItems:'center', gap:'5px', padding:'4px 10px', borderRadius:'7px', border:'none', background:'rgba(239,68,68,0.12)', color:'#ef4444', fontSize:'12px', fontWeight:'600', cursor:'pointer' }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                <path d="M10 11v6"/><path d="M14 11v6"/>
              </svg>
              Eliminar {seleccionados.size}
            </button>
          )}
        </div>
        <div style={{ display:'flex', gap:'8px' }}>
          <button onClick={handleCargarBase} style={btn('secondary')}>Catálogo base</button>
          <button onClick={openNew} style={btn()}>+ Nueva cuenta</button>
        </div>
      </div>

      {grupos.map(tipo => {
        const rows = cuentas.filter(c => c.tipo === tipo).sort((a,b) => a.codigo.localeCompare(b.codigo))
        if (!rows.length) return null
        const color = TIPO_COLORS[tipo]
        return (
          <div key={tipo} style={{ marginBottom:'28px' }}>
            <div style={{ fontSize:'11px', fontWeight:'700', color, textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:'6px', paddingBottom:'6px', borderBottom:`2px solid ${color}30` }}>
              {tipo}S — {prefijos[tipo].toUpperCase()}
            </div>
            {rows.map(c => {
              const marcado = seleccionados.has(c.id)
              return (
                <div key={c.id} onClick={() => toggleSelec(c.id)} style={{
                  display:'flex', alignItems:'center', gap:'10px', flexWrap:'wrap',
                  padding:'8px 6px', borderBottom:'1px solid var(--border)',
                  opacity: c.activa ? 1 : 0.5,
                  background: marcado ? 'rgba(88,86,214,0.08)' : 'transparent',
                  borderRadius:'6px', cursor:'pointer',
                  transition:'background 0.12s',
                }}>
                  <CkBox checked={marcado} onChange={() => toggleSelec(c.id)} onClick={e => e.stopPropagation()} />
                  <span style={{ fontWeight:'700', color:'var(--accent)', fontFamily:'monospace', fontSize:'13px', minWidth:'42px', flexShrink:0 }}>{c.codigo}</span>
                  <span style={{ flex:'1 1 140px', fontSize:'13px', color:'var(--text-1)', fontWeight:'500' }}>{c.nombre}</span>
                  {c.subtipo && <span style={{ fontSize:'11px', color:'var(--text-muted)', flex:'0 1 auto' }}>{c.subtipo}</span>}
                  <span style={{ fontSize:'11px', fontWeight:'600', padding:'2px 8px', borderRadius:'20px', flexShrink:0,
                    background: c.activa ? '#dcfce720':'var(--inner-bg)',
                    color: c.activa ? '#16a34a':'var(--text-muted)' }}>
                    {c.activa ? 'Activa' : 'Inactiva'}
                  </span>
                  <div onClick={e => e.stopPropagation()} style={{ display:'flex', gap:'5px', marginLeft:'auto', flexShrink:0 }}>
                    <button onClick={() => openEdit(c)} style={btnSm()}>Editar</button>
                    <button onClick={() => handleToggle(c)} style={btnSm()}>{c.activa ? 'Desactivar':'Activar'}</button>
                    <button onClick={() => handleDelete(c)} style={btnSm('danger')}>Eliminar</button>
                  </div>
                </div>
              )
            })}
          </div>
        )
      })}

      {confirmBulk && (
        <Modal title="Eliminar cuentas seleccionadas" onClose={() => setConfirmBulk(false)}>
          <p style={{ color:'var(--text-1)', fontSize:'14px', lineHeight:'1.5', marginBottom:'8px' }}>
            ¿Eliminar <strong>{seleccionados.size}</strong> cuenta{seleccionados.size > 1 ? 's' : ''} seleccionada{seleccionados.size > 1 ? 's' : ''}?
          </p>
          <p style={{ color:'var(--text-muted)', fontSize:'12px', marginBottom:'20px' }}>Esta acción no se puede deshacer.</p>
          <div style={{ display:'flex', gap:'8px', justifyContent:'flex-end' }}>
            <button type="button" onClick={() => setConfirmBulk(false)} style={btn('secondary')}>Cancelar</button>
            <button type="button" onClick={handleBulkDelete} style={btn('danger')}>Eliminar</button>
          </div>
        </Modal>
      )}

      {modal && (() => {
        const rango = TIPO_RANGO[form.tipo]
        const codigoNum = parseInt(form.codigo)
        const fueraRango = form.codigo && !isNaN(codigoNum) && (codigoNum < rango.min || codigoNum > rango.max)
        const subtiposDisp = SUBTIPO_OPCIONES[form.tipo] || []
        const codigoYaExiste = form.codigo && cuentas.some(c =>
          c.codigo === form.codigo.trim() && (modal.mode === 'new' || c.id !== modal.cuenta?.id)
        )
        const nombreYaExiste = form.nombre && cuentas.some(c =>
          c.nombre.trim().toLowerCase() === form.nombre.trim().toLowerCase() && (modal.mode === 'new' || c.id !== modal.cuenta?.id)
        )
        const cuentaConflicto = codigoYaExiste ? cuentas.find(c => c.codigo === form.codigo.trim()) : null
        const nombreConflicto = nombreYaExiste ? cuentas.find(c => c.nombre.trim().toLowerCase() === form.nombre.trim().toLowerCase()) : null
        const hayError = fueraRango || codigoYaExiste || nombreYaExiste
        return (
          <Modal title={modal.mode === 'new' ? 'Nueva cuenta' : 'Editar cuenta'} onClose={() => setModal(null)}>
            <form onSubmit={e => { if (hayError) { e.preventDefault(); return } handleSave(e) }} style={{ display:'flex', flexDirection:'column', gap:'14px' }}>
              <Field label="Tipo">
                <select value={form.tipo} onChange={e => modal.mode === 'new' ? handleTipoChange(e.target.value) : setForm(f=>({...f,tipo:e.target.value}))} style={inp()}>
                  {['ACTIVO','PASIVO','CAPITAL','INGRESO','GASTO'].map(t => <option key={t}>{t}</option>)}
                </select>
              </Field>
              <Field label={`Código (rango válido: ${rango.min}–${rango.max})`}>
                <input
                  value={form.codigo}
                  onChange={e => setForm(f=>({...f,codigo:e.target.value}))}
                  placeholder={`Ej: ${rango.min + 100}`}
                  list="codigos-existentes"
                  style={{ ...inp(), borderColor: hayError ? '#dc2626' : undefined }}
                  required
                />
                <datalist id="codigos-existentes">
                  {cuentas.filter(c => c.tipo === form.tipo).map(c => <option key={c.id} value={c.codigo}>{c.codigo} — {c.nombre}</option>)}
                </datalist>
                {fueraRango && !codigoYaExiste && (
                  <span style={{ fontSize:'11px', color:'#dc2626', marginTop:'2px', display:'block' }}>
                    ⚠ Código fuera del rango para {form.tipo} ({rango.min}–{rango.max})
                  </span>
                )}
                {codigoYaExiste && (
                  <span style={{ fontSize:'11px', color:'#dc2626', marginTop:'2px', display:'block' }}>
                    ✕ Este código ya existe: {cuentaConflicto?.codigo} — {cuentaConflicto?.nombre}
                  </span>
                )}
              </Field>
              <Field label="Nombre">
                <input
                  value={form.nombre}
                  onChange={e => setForm(f=>({...f,nombre:e.target.value}))}
                  placeholder="Nombre de la cuenta"
                  list="nombres-existentes"
                  style={{ ...inp(), borderColor: nombreYaExiste ? '#dc2626' : undefined }}
                  required
                />
                <datalist id="nombres-existentes">
                  {cuentas.filter(c => c.tipo === form.tipo).map(c => <option key={c.id} value={c.nombre}>{c.codigo} — {c.nombre}</option>)}
                </datalist>
                {nombreYaExiste && (
                  <span style={{ fontSize:'11px', color:'#dc2626', marginTop:'2px', display:'block' }}>
                    ✕ Este nombre ya existe: {nombreConflicto?.codigo} — {nombreConflicto?.nombre}
                  </span>
                )}
              </Field>
              <Field label="Subtipo (opcional)">
                <input
                  value={form.subtipo}
                  onChange={e => setForm(f=>({...f,subtipo:e.target.value}))}
                  placeholder={subtiposDisp[0] || 'Ej: Activo Corriente'}
                  list={`subtipo-opts-${form.tipo}`}
                  style={inp()}
                />
                <datalist id={`subtipo-opts-${form.tipo}`}>
                  {subtiposDisp.map(s => <option key={s} value={s} />)}
                </datalist>
              </Field>
              <div style={{ display:'flex', gap:'8px', justifyContent:'flex-end', marginTop:'6px' }}>
                <button type="button" onClick={() => setModal(null)} style={btn('secondary')}>Cancelar</button>
                <button type="submit" disabled={saving || hayError} style={btn()}>{saving ? 'Guardando…':'Guardar'}</button>
              </div>
            </form>
          </Modal>
        )
      })()}
    </div>
  )
}

// ── MÓDULO 2: LIBRO DIARIO ───────────────────────────────────────────────────

function DiarioTab({ cuentas, asientos, onReload, userId, empresaId, empresaNombre = '' }) {
  const _hoyY = new Date().getFullYear()
  const _anos = [...new Set(asientos.map(a => new Date(a.fecha+'T00:00:00').getFullYear()))].sort((a,b)=>b-a)
  const [year, setYear] = useState(() => _anos.includes(_hoyY) ? _hoyY : (_anos[0] || _hoyY))
  const [mes, setMes]   = useState(null)
  const handleSetYear = (y) => { setYear(y); setMes(null) }
  const handleSetMes  = (m) => setMes(mes===m ? null : m)
  const mesesDisp = [...new Set(asientos.filter(a => new Date(a.fecha+'T00:00:00').getFullYear()===year).map(a => new Date(a.fecha+'T00:00:00').getMonth()+1))].sort((a,b)=>a-b)
  const periodoLabel = mes !== null ? `${MESES[mes-1]} ${year}` : `Año ${year}`
  const [modal, setModal]     = useState(null)
  const [confirmBox, setConfirmBox] = useState(null)
  const [expanded, setExpanded]     = useState(null)

  const filtered = asientos
    .filter(a => { const d = new Date(a.fecha+'T00:00:00'); return d.getFullYear()===year && (mes===null || d.getMonth()+1===mes) })
    .sort((a,b) => a.fecha.localeCompare(b.fecha))

  const handleAnular = async (a) => {
    await supabase.from('conta_auditoria').insert({ user_id:userId, empresa_id:empresaId, asiento_id:a.id, asiento_descripcion:a.descripcion, accion:'ANULADO', datos_antes:a, datos_despues:{...a, estado:'ANULADO'} })
    await supabase.from('conta_asientos').update({ estado:'ANULADO' }).eq('id',a.id)
    setConfirmBox(null); onReload()
  }
  const handleDelete = async (a) => {
    await supabase.from('conta_auditoria').insert({ user_id:userId, empresa_id:empresaId, asiento_id:a.id, asiento_descripcion:a.descripcion, accion:'ELIMINADO', datos_antes:{ ...a, lineas:a.conta_lineas } })
    await supabase.from('conta_asientos').delete().eq('id',a.id)
    setConfirmBox(null); onReload()
  }

  return (
    <div>
      <div style={{ marginBottom:'20px' }}>
        {_anos.length > 0 && <div style={{ display:'flex', gap:'6px', marginBottom:'8px', flexWrap:'wrap' }}>
          {_anos.map(y => <button key={y} onClick={()=>handleSetYear(y)} style={{ padding:'5px 16px', borderRadius:'7px', border:'none', fontSize:'13px', fontWeight:year===y?'700':'400', background:year===y?'var(--accent)':'var(--inner-bg)', color:year===y?'#fff':'var(--text-muted)', cursor:'pointer' }}>{y}</button>)}
        </div>}
        {mesesDisp.length > 0 && <div style={{ display:'flex', gap:'5px', marginBottom:'10px', flexWrap:'wrap' }}>
          {mesesDisp.map(m => <button key={m} onClick={()=>handleSetMes(m)} style={{ padding:'4px 12px', borderRadius:'7px', border:'1px solid var(--border)', fontSize:'12px', fontWeight:mes===m?'700':'400', background:mes===m?'var(--accent-soft)':'transparent', color:mes===m?'var(--accent)':'var(--text-muted)', cursor:'pointer' }}>{MESES[m-1]}</button>)}
        </div>}
        <div style={{ display:'flex', alignItems:'center', gap:'10px', flexWrap:'wrap' }}>
          <span style={{ fontSize:'13px', color:'var(--text-muted)' }}>Período: <strong style={{ color:'var(--text-1)' }}>{periodoLabel}</strong> — {filtered.length} asientos</span>
          <div style={{ marginLeft:'auto', display:'flex', gap:'8px' }}>
            <button onClick={() => {
              const TIPO_TXT = { GENERAL:'General', VENTA:'Venta', COMPRA:'Compra' }
              let totD = 0, totH = 0
              const cuerpo = filtered.map((a, i) => {
                const anulado = a.estado === 'ANULADO'
                const lineas = [...(a.conta_lineas||[])].sort((x,y)=>(x.orden||0)-(y.orden||0))
                const sumaD = lineas.reduce((s,l)=>s+(parseFloat(l.debito)||0),0)
                const sumaH = lineas.reduce((s,l)=>s+(parseFloat(l.credito)||0),0)
                if (!anulado) { totD += sumaD; totH += sumaH }
                const datos = [
                  `Partida No. ${i+1}`, fechaCorta(a.fecha), TIPO_TXT[a.tipo] || a.tipo,
                  a.no_factura ? `Doc. ${escHTML(a.no_factura)}` : '', a.nit ? `NIT ${escHTML(a.nit)}` : '',
                ].filter(Boolean).join(' &nbsp;·&nbsp; ')
                return `<tbody class="${anulado ? 'anulada' : ''}">
                  <tr class="pda"><td colspan="4">${datos}${anulado ? ' &nbsp;<span class="tag">ANULADA — no suma</span>' : ''}</td></tr>
                  ${lineas.map(l => {
                    const d = parseFloat(l.debito)||0, h = parseFloat(l.credito)||0
                    return `<tr><td class="c">${escHTML(l.conta_cuentas?.codigo || '')}</td>
                      <td class="${h && !d ? 'hab' : ''}">${escHTML(l.conta_cuentas?.nombre || '–')}</td>
                      <td class="r">${d ? fmtCont(d) : ''}</td><td class="r">${h ? fmtCont(h) : ''}</td></tr>`
                  }).join('')}
                  <tr class="vc"><td></td><td>V/ ${escHTML(a.descripcion || '')}</td><td class="r">${fmtCont(sumaD)}</td><td class="r">${fmtCont(sumaH)}</td></tr>
                  <tr class="sp"><td colspan="4"></td></tr>
                </tbody>`
              }).join('')
              abrirReporteFormal({
                titulo: 'Libro Diario',
                periodo: periodoFormal(year, mes),
                empresa: empresaNombre,
                css: `th:nth-child(1){width:60px} th:nth-child(3),th:nth-child(4){width:110px}
                  tbody{page-break-inside:avoid}
                  tr.pda td{background:#f0f0f0;font-weight:bold;border:1px solid #666}
                  td.hab{padding-left:28px}
                  tr.vc td{font-style:italic;border-top:1px solid #666}
                  tr.vc td.r{font-style:normal;font-weight:bold;border-top:1px solid #000}
                  tbody.anulada td{color:#999}
                  .tag{font-size:7pt;font-weight:bold;color:#b91c1c}`,
                contenido: `<table>
                  <thead><tr><th>Código</th><th>Cuenta / Concepto</th><th>Debe</th><th>Haber</th></tr></thead>
                  ${cuerpo}
                  <tbody><tr class="final"><td></td><td>TOTALES DEL PERÍODO (${filtered.filter(a=>a.estado!=='ANULADO').length} partidas)</td>
                    <td class="r">${fmtCont(totD)}</td><td class="r">${fmtCont(totH)}</td></tr></tbody>
                </table>`,
              })
            }} style={{ padding:'7px 14px', borderRadius:'8px', border:'1.5px solid var(--accent)', background:'transparent', color:'var(--accent)', fontWeight:'600', fontSize:'12px', cursor:'pointer' }}>Descargar PDF</button>
            <button onClick={() => setModal({ mode:'new' })} style={btn()}>+ Nuevo asiento</button>
          </div>
        </div>
      </div>

      <table style={{ width:'100%', borderCollapse:'collapse' }}>
        <thead>
          <tr style={{ borderBottom:'1px solid var(--border)' }}>
            {['Fecha','Tipo','Descripción','Factura','NIT','Total',''].map(h=><th key={h} style={th()}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 && (
            <tr><td colSpan={7} style={{ padding:'36px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px' }}>
              Sin asientos en este período
              {asientos.length > 0 && (
                <div style={{ marginTop:'6px', fontSize:'12px', color:'var(--accent)' }}>
                  Hay {asientos.length} asiento{asientos.length > 1 ? 's' : ''} en otros períodos — cambia el mes para verlos
                </div>
              )}
            </td></tr>
          )}
          {filtered.map(a => (
            <Fragment key={a.id}>
              <tr style={{ borderBottom:'1px solid var(--border)', opacity: a.estado==='ANULADO' ? 0.5 : 1 }}>
                <td style={{ padding:'9px 10px', fontSize:'12px', color:'var(--text-muted)', whiteSpace:'nowrap' }}>{a.fecha}</td>
                <td style={{ padding:'9px 10px' }}><TipoBadge tipo={a.tipo} estado={a.estado} /></td>
                <td style={{ padding:'9px 10px', fontSize:'13px', color:'var(--text-1)', maxWidth:'200px' }}>
                  <button onClick={() => setExpanded(expanded===a.id ? null : a.id)}
                    style={{ background:'none', border:'none', color:'var(--text-1)', fontSize:'13px', cursor:'pointer', textAlign:'left', padding:0, textDecoration: expanded===a.id ? 'underline':'none' }}>
                    {a.descripcion}
                  </button>
                </td>
                <td style={{ padding:'9px 10px', fontSize:'12px', color:'var(--text-muted)' }}>{a.no_factura||'–'}</td>
                <td style={{ padding:'9px 10px', fontSize:'12px', color:'var(--text-muted)' }}>{a.nit||'–'}</td>
                <td style={{ padding:'9px 10px', fontSize:'13px', fontVariantNumeric:'tabular-nums' }}>{a.total ? Q(a.total) : '–'}</td>
                <td style={{ padding:'9px 10px' }}>
                  {a.estado==='ACTIVO' && (
                    <div style={{ display:'flex', gap:'4px', justifyContent:'flex-end' }}>
                      <button onClick={() => setModal({ mode:'edit', asiento:a })} style={btnSm()}>Editar</button>
                      <button onClick={() => setConfirmBox({ action:'anular', asiento:a, step:1 })} style={btnSm('warn')}>Anular</button>
                      <button onClick={() => setConfirmBox({ action:'delete', asiento:a, step:1 })} style={btnSm('danger')}>Eliminar</button>
                    </div>
                  )}
                </td>
              </tr>
              {expanded===a.id && (
                <tr style={{ background:'var(--inner-bg)', borderBottom:'1px solid var(--border)' }}>
                  <td colSpan={7} style={{ padding:'12px 20px' }}>
                    <table style={{ width:'100%', borderCollapse:'collapse' }}>
                      <thead><tr>{['Cuenta','Debe','Haber'].map(h=><th key={h} style={{...th(), padding:'4px 8px'}}>{h}</th>)}</tr></thead>
                      <tbody>
                        {(a.conta_lineas||[]).sort((x,y)=>x.orden-y.orden).map(l=>(
                          <tr key={l.id} style={{ borderBottom:'1px solid var(--border)' }}>
                            <td style={{ padding:'5px 8px', fontSize:'12px' }}>{l.conta_cuentas ? `${l.conta_cuentas.codigo} — ${l.conta_cuentas.nombre}` : '–'}</td>
                            <td style={{ padding:'5px 8px', fontSize:'12px', color:'#16a34a' }}>{l.debito>0 ? Q(l.debito) : '–'}</td>
                            <td style={{ padding:'5px 8px', fontSize:'12px', color:'#dc2626' }}>{l.credito>0 ? Q(l.credito) : '–'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>

      {modal && <AsientoModal mode={modal.mode} asiento={modal.asiento} prefill={modal.prefill} cuentas={cuentas} onClose={()=>setModal(null)} onSaved={onReload} userId={userId} empresaId={empresaId} />}

      {confirmBox && confirmBox.step === 1 && (
        <Modal title={confirmBox.action==='delete' ? 'Eliminar asiento' : 'Anular asiento'} onClose={()=>setConfirmBox(null)}>
          <p style={{ color:'var(--text-1)', fontSize:'14px', marginBottom:'6px', lineHeight:'1.5' }}>
            {confirmBox.action==='delete'
              ? `¿Deseas eliminar el asiento "${confirmBox.asiento.descripcion}"?`
              : `¿Deseas anular el asiento "${confirmBox.asiento.descripcion}"?`}
          </p>
          <p style={{ color:'var(--text-muted)', fontSize:'12px', marginBottom:'20px' }}>
            {confirmBox.action==='delete'
              ? 'El asiento y sus partidas serán eliminados permanentemente.'
              : 'El asiento quedará registrado pero no afectará los libros.'}
          </p>
          <div style={{ display:'flex', gap:'8px', justifyContent:'flex-end' }}>
            <button onClick={()=>setConfirmBox(null)} style={btn('secondary')}>Cancelar</button>
            <button onClick={()=>setConfirmBox(p=>({...p, step:2}))} style={btn('danger')}>
              {confirmBox.action==='delete' ? 'Sí, eliminar' : 'Sí, anular'}
            </button>
          </div>
        </Modal>
      )}
      {confirmBox && confirmBox.step === 2 && (
        <Modal title="¿Estás completamente seguro?" onClose={()=>setConfirmBox(null)}>
          <div style={{ textAlign:'center', padding:'8px 0 20px' }}>
            <div style={{ fontSize:'36px', marginBottom:'12px' }}>⚠️</div>
            <p style={{ color:'var(--text-1)', fontSize:'14px', fontWeight:'600', marginBottom:'6px' }}>
              Esta acción {confirmBox.action==='delete' ? 'eliminará' : 'anulará'} definitivamente el asiento:
            </p>
            <p style={{ color:'var(--accent)', fontSize:'13px', marginBottom:'8px', fontStyle:'italic' }}>
              "{confirmBox.asiento.descripcion}"
            </p>
            <p style={{ color:'#dc2626', fontSize:'12px', fontWeight:'600' }}>
              {confirmBox.action==='delete' ? 'No se puede recuperar después de eliminar.' : 'El asiento quedará anulado y no podrá reactivarse.'}
            </p>
          </div>
          <div style={{ display:'flex', gap:'8px', justifyContent:'flex-end' }}>
            <button onClick={()=>setConfirmBox(null)} style={btn('secondary')}>Cancelar</button>
            <button onClick={()=>confirmBox.action==='delete' ? handleDelete(confirmBox.asiento) : handleAnular(confirmBox.asiento)} style={btn('danger')}>
              {confirmBox.action==='delete' ? 'Eliminar definitivamente' : 'Anular definitivamente'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// ── MINI MODAL: NUEVA CUENTA DESDE ASIENTO ───────────────────────────────────

function NuevaCuentaMiniModal({ userId, empresaId, cuentas, queryInicial, onClose, onCreada }) {
  const [form, setForm] = useState(() => {
    const tipo = 'ACTIVO'
    return { tipo, codigo: '', nombre: queryInicial || '', subtipo: '' }
  })
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    setForm(f => ({ ...f, codigo: '' }))
  }, [form.tipo])

  const rango = TIPO_RANGO[form.tipo]
  const codigoNum = parseInt(form.codigo)
  const codigoFueraRango = form.codigo && !isNaN(codigoNum) && (codigoNum < rango.min || codigoNum > rango.max)
  const codigoYaExiste = cuentas.some(c => c.codigo === form.codigo)
  const nombreYaExiste = form.nombre.trim() && cuentas.some(c => c.nombre.toLowerCase() === form.nombre.trim().toLowerCase())
  const hayError = codigoYaExiste || nombreYaExiste

  const handleSave = async () => {
    if (hayError || !form.codigo || !form.nombre.trim()) return
    setSaving(true)
    setErrorMsg('')
    try {
      const { data, error } = await supabase.from('conta_cuentas').insert({
        user_id: userId, empresa_id: empresaId,
        codigo: form.codigo.trim(), nombre: form.nombre.trim(),
        tipo: form.tipo, subtipo: form.subtipo, activa: true,
      }).select().single()
      if (error) { setErrorMsg(error.message); return }
      onCreada(data)
    } finally { setSaving(false) }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 3000,
      background: 'rgba(0,0,0,0.65)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{
        background: 'var(--card-bg)', borderRadius: '16px',
        padding: '24px', width: '100%', maxWidth: '420px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
        border: '1px solid var(--border)',
      }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'16px' }}>
          <div>
            <h3 style={{ margin:'0 0 2px', fontSize:'15px', fontWeight:'700', color:'var(--text-1)' }}>Nueva cuenta al catálogo</h3>
            <p style={{ margin:0, fontSize:'11px', color:'var(--text-muted)' }}>La cuenta se agregará y quedará seleccionada automáticamente.</p>
          </div>
          <button onClick={onClose} style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:'20px', lineHeight:1, padding:'0 0 0 8px' }}>×</button>
        </div>

        <Field label="Tipo">
          <select value={form.tipo} onChange={e => setForm(f=>({...f,tipo:e.target.value}))} style={inp()}>
            {Object.keys(TIPO_RANGO).map(t=><option key={t} value={t}>{t.charAt(0)+t.slice(1).toLowerCase()}</option>)}
          </select>
        </Field>

        <div style={{ marginTop:'10px' }}>
          <Field label={`Código (${rango.min}–${rango.max})`}>
            <input value={form.codigo} onChange={e=>setForm(f=>({...f,codigo:e.target.value}))}
              placeholder={`Ej: ${rango.min+100}`}
              list="mini-codigos-existentes"
              style={{ ...inp(), borderColor: codigoYaExiste ? '#dc2626' : codigoFueraRango ? '#f59e0b' : undefined }}
            />
            <datalist id="mini-codigos-existentes">
              {cuentas.filter(c=>c.tipo===form.tipo).map(c=><option key={c.id} value={c.codigo}>{c.codigo} — {c.nombre}</option>)}
            </datalist>
            {codigoYaExiste && <span style={{ fontSize:'11px', color:'#dc2626', marginTop:'2px', display:'block' }}>✕ Código ya existe en el catálogo</span>}
            {codigoFueraRango && !codigoYaExiste && <span style={{ fontSize:'11px', color:'#f59e0b', marginTop:'2px', display:'block' }}>⚠ Fuera del rango {rango.min}–{rango.max}</span>}
          </Field>
        </div>

        <div style={{ marginTop:'10px' }}>
          <Field label="Nombre de la cuenta">
            <input value={form.nombre} onChange={e=>setForm(f=>({...f,nombre:e.target.value}))}
              placeholder="Ej: Caja general"
              list="mini-nombres-existentes"
              style={{ ...inp(), borderColor: nombreYaExiste ? '#dc2626' : undefined }}
              autoFocus
            />
            <datalist id="mini-nombres-existentes">
              {cuentas.filter(c=>c.tipo===form.tipo).map(c=><option key={c.id} value={c.nombre}>{c.codigo} — {c.nombre}</option>)}
            </datalist>
            {nombreYaExiste && <span style={{ fontSize:'11px', color:'#dc2626', marginTop:'2px', display:'block' }}>✕ Nombre ya existe en el catálogo</span>}
          </Field>
        </div>

        <div style={{ marginTop:'10px', marginBottom:'4px' }}>
          <Field label="Subtipo (opcional)">
            <select value={form.subtipo} onChange={e=>setForm(f=>({...f,subtipo:e.target.value}))} style={inp()}>
              <option value="">— Sin subtipo —</option>
              {(SUBTIPO_OPCIONES[form.tipo]||[]).map(s=><option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        </div>

        {errorMsg && <div style={{ fontSize:'12px', color:'#dc2626', marginTop:'8px' }}>{errorMsg}</div>}

        <div style={{ display:'flex', justifyContent:'flex-end', gap:'8px', marginTop:'18px' }}>
          <button type="button" onClick={onClose} style={btn('secondary')}>Cancelar</button>
          <button type="button" onClick={handleSave}
            disabled={hayError || !form.codigo || !form.nombre.trim() || saving}
            style={{ ...btn(), opacity:(hayError||!form.codigo||!form.nombre.trim()||saving)?0.5:1 }}>
            {saving ? 'Guardando…' : 'Crear y seleccionar'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── MODAL CREAR / EDITAR ASIENTO ─────────────────────────────────────────────

function AsientoModal({ mode, asiento, prefill, cuentas, onClose, onSaved, userId, empresaId }) {
  const hoy = new Date()
  const todayStr = `${hoy.getFullYear()}-${String(hoy.getMonth()+1).padStart(2,'0')}-${String(hoy.getDate()).padStart(2,'0')}`

  const [form, setForm] = useState({
    fecha:       asiento?.fecha || todayStr,
    descripcion: prefill?.descripcion || asiento?.descripcion || '',
    tipo:        prefill?.tipo || asiento?.tipo || 'GENERAL',
    no_factura:  asiento?.no_factura || '',
    nit:         asiento?.nit || '',
    total:       asiento?.total || '',
  })
  const [lineas, setLineas] = useState(() =>
    prefill?.lineas?.length
      ? prefill.lineas
      : asiento?.conta_lineas?.length
        ? asiento.conta_lineas.map(l=>({ cuenta_id:l.cuenta_id, debito:l.debito||0, credito:l.credito||0, orden:l.orden||0 }))
        : [{ cuenta_id:'', debito:0, credito:0, orden:0 }, { cuenta_id:'', debito:0, credito:0, orden:1 }]
  )
  const [totalesRef, setTotalesRef] = useState(() => {
    const n = prefill?.lineas?.length || asiento?.conta_lineas?.length || 2
    return Array(n).fill('')
  })
  const [saving, setSaving] = useState(false)
  const [cuentasAdicionales, setCuentasAdicionales] = useState([])
  const [miniModal, setMiniModal] = useState(null) // { lineaIdx, query }

  const calcIVA = (t) => { const base = (parseFloat(t)||0)/1.12; return { base:+base.toFixed(2), iva:+((parseFloat(t)||0)-base).toFixed(2) } }

  const totalDeb  = lineas.reduce((s,l)=>s+(parseFloat(l.debito)||0), 0)
  const totalCre  = lineas.reduce((s,l)=>s+(parseFloat(l.credito)||0), 0)
  const cuadra    = Math.abs(totalDeb-totalCre) < 0.01 && totalDeb > 0
  const totalBase = totalesRef.reduce((s,t)=>s+(t ? calcIVA(t).base : 0), 0)
  const totalIVA  = totalesRef.reduce((s,t)=>s+(t ? calcIVA(t).iva  : 0), 0)
  const hayTotRef = totalesRef.some(t => !!t)
  const esFactura = ['VENTA','COMPRA'].includes(form.tipo)

  const setLinea = (i, field, val) => setLineas(ls => ls.map((l,idx) => idx===i ? {...l,[field]:val} : l))
  const setTotalRef = (i, val) => setTotalesRef(ts => ts.map((t,idx) => idx===i ? val : t))
  const addLinea = () => { setLineas(ls => [...ls, { cuenta_id:'', debito:0, credito:0, orden:ls.length }]); setTotalesRef(ts => [...ts, '']) }
  const remLinea = (i) => { if (lineas.length>2) { setLineas(ls=>ls.filter((_,idx)=>idx!==i)); setTotalesRef(ts=>ts.filter((_,idx)=>idx!==i)) } }

  const handleAddNueva = (lineaIdx, query) => setMiniModal({ lineaIdx, query })
  const handleCuentaCreada = (nuevaCuenta) => {
    setCuentasAdicionales(prev => [...prev, nuevaCuenta])
    if (miniModal !== null) setLinea(miniModal.lineaIdx, 'cuenta_id', nuevaCuenta.id)
    setMiniModal(null)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!cuadra) return
    setSaving(true)
    try {
      const { base, iva } = esFactura ? calcIVA(form.total) : { base:null, iva:null }
      const payload = {
        user_id:userId, empresa_id:empresaId, fecha:form.fecha, descripcion:form.descripcion, tipo:form.tipo,
        no_factura: form.no_factura||null, nit:form.nit||null,
        total: form.total ? parseFloat(form.total) : null,
        base_imponible:base, iva, estado:'ACTIVO',
      }
      const lineasPayload = (i, aid) => lineas.filter(l=>l.cuenta_id).map((l,idx)=>({
        asiento_id:aid, user_id:userId, empresa_id:empresaId, cuenta_id:l.cuenta_id,
        debito:parseFloat(l.debito)||0, credito:parseFloat(l.credito)||0, orden:idx,
      }))

      if (mode==='new') {
        const { data:newA } = await supabase.from('conta_asientos').insert(payload).select().single()
        await supabase.from('conta_lineas').insert(lineasPayload(0, newA.id))
      } else {
        await supabase.from('conta_auditoria').insert({
          user_id:userId, empresa_id:empresaId, asiento_id:asiento.id, asiento_descripcion:asiento.descripcion,
          accion:'EDITADO',
          datos_antes:{ ...asiento, lineas:asiento.conta_lineas },
          datos_despues:{ ...payload, lineas },
        })
        await supabase.from('conta_asientos').update({ ...payload, updated_at:new Date().toISOString() }).eq('id',asiento.id)
        await supabase.from('conta_lineas').delete().eq('asiento_id',asiento.id)
        await supabase.from('conta_lineas').insert(lineasPayload(0, asiento.id))
      }
      onSaved(); onClose()
    } finally { setSaving(false) }
  }

  const cActivas = [...cuentas, ...cuentasAdicionales].filter(c=>c.activa).sort((a,b)=>a.codigo.localeCompare(b.codigo))
  const { base: prevBase, iva: prevIva } = esFactura && form.total ? calcIVA(form.total) : {}

  return (
    <>
    <Modal title={mode==='new' ? 'Nuevo asiento' : 'Editar asiento'} onClose={onClose} wide>
      <form onSubmit={handleSave}>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'12px', marginBottom:'12px' }}>
          <Field label="Fecha"><input type="date" value={form.fecha} onChange={e=>setForm(f=>({...f,fecha:e.target.value}))} style={inp()} required /></Field>
          <Field label="Tipo">
            <select value={form.tipo} onChange={e=>setForm(f=>({...f,tipo:e.target.value}))} style={inp()}>
              <option value="GENERAL">General</option>
              <option value="VENTA">Venta</option>
              <option value="COMPRA">Compra</option>
            </select>
          </Field>
        </div>

        {esFactura && (
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:'12px', marginBottom:'12px', padding:'12px', background:'var(--inner-bg)', borderRadius:'10px' }}>
            <Field label="No. Factura"><input value={form.no_factura} onChange={e=>setForm(f=>({...f,no_factura:e.target.value}))} placeholder="001-0001" style={inp()} /></Field>
            <Field label="NIT"><input value={form.nit} onChange={e=>setForm(f=>({...f,nit:e.target.value}))} placeholder="1234567-8" style={inp()} /></Field>
            <Field label="Total (con IVA)"><input type="number" step="0.01" value={form.total} onChange={e=>setForm(f=>({...f,total:e.target.value}))} placeholder="0.00" style={inp()} /></Field>
            {prevBase !== undefined && (
              <div style={{ gridColumn:'1/-1', display:'flex', gap:'20px', fontSize:'12px', color:'var(--text-muted)' }}>
                <span>Base imponible: <strong style={{ color:'var(--text-1)' }}>{Q(prevBase)}</strong></span>
                <span>IVA 12%: <strong style={{ color:'var(--text-1)' }}>{Q(prevIva)}</strong></span>
              </div>
            )}
          </div>
        )}

        <div style={{ marginBottom:'12px' }}>
          <div style={{ fontSize:'11px', fontWeight:'700', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:'8px' }}>Partidas</div>
          <table style={{ width:'100%', borderCollapse:'collapse', tableLayout:'fixed' }}>
            <colgroup>
              <col style={{ width:'auto' }} />
              <col style={{ width:'88px' }} />
              <col style={{ width:'82px' }} />
              <col style={{ width:'72px' }} />
              <col style={{ width:'90px' }} />
              <col style={{ width:'90px' }} />
              <col style={{ width:'26px' }} />
            </colgroup>
            <thead>
              <tr style={{ borderBottom:'1px solid var(--border)' }}>
                <th style={th()}>Cuenta</th>
                <th style={{ ...th(), textAlign:'right', color:'#7c6ef0', fontSize:'11px', borderLeft:'1px solid rgba(88,86,214,0.2)' }}>Total c/IVA</th>
                <th style={{ ...th(), textAlign:'right', color:'var(--text-muted)', fontSize:'11px' }}>Base</th>
                <th style={{ ...th(), textAlign:'right', color:'var(--text-muted)', fontSize:'11px', borderRight:'1px solid rgba(88,86,214,0.2)' }}>IVA 12%</th>
                <th style={{ ...th(), textAlign:'right' }}>Debe (Q)</th>
                <th style={{ ...th(), textAlign:'right' }}>Haber (Q)</th>
                <th style={{ width:'26px' }}></th>
              </tr>
            </thead>
            <tbody>
              {lineas.map((l,i)=>(
                <tr key={i} style={{ borderBottom:'1px solid var(--border)' }}>
                  <td style={{ padding:'5px 6px' }}>
                    <CuentaSearch
                      cuentas={cActivas}
                      value={l.cuenta_id}
                      onChange={v => setLinea(i, 'cuenta_id', v)}
                      style={{...inp(), fontSize:'12px', width:'100%', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}
                      onAddNueva={(q) => handleAddNueva(i, q)}
                    />
                  </td>
                  <td style={{ padding:'5px 4px', background:'rgba(88,86,214,0.05)', borderLeft:'1px solid rgba(88,86,214,0.2)' }}>
                    <input type="number" step="0.01" min="0" value={totalesRef[i]||''} placeholder="0.00" onChange={e=>setTotalRef(i,e.target.value)} style={{...inp(), textAlign:'right', width:'100%', borderColor:'rgba(88,86,214,0.35)', fontSize:'12px'}} />
                  </td>
                  <td style={{ padding:'5px 6px', textAlign:'right', fontSize:'12px', color: totalesRef[i] ? 'var(--text-1)' : 'var(--text-muted)', background:'rgba(88,86,214,0.05)', whiteSpace:'nowrap' }}>
                    {totalesRef[i] ? Q(calcIVA(totalesRef[i]).base) : '–'}
                  </td>
                  <td style={{ padding:'5px 6px', textAlign:'right', fontSize:'12px', color: totalesRef[i] ? '#7c6ef0' : 'var(--text-muted)', background:'rgba(88,86,214,0.05)', whiteSpace:'nowrap', borderRight:'1px solid rgba(88,86,214,0.2)' }}>
                    {totalesRef[i] ? Q(calcIVA(totalesRef[i]).iva) : '–'}
                  </td>
                  <td style={{ padding:'5px 4px' }}>
                    <input type="number" step="0.01" min="0" value={l.debito||''} placeholder="0.00" onChange={e=>setLinea(i,'debito',e.target.value)} style={{...inp(), textAlign:'right', width:'100%', fontSize:'12px'}} />
                  </td>
                  <td style={{ padding:'5px 4px' }}>
                    <input type="number" step="0.01" min="0" value={l.credito||''} placeholder="0.00" onChange={e=>setLinea(i,'credito',e.target.value)} style={{...inp(), textAlign:'right', width:'100%', fontSize:'12px'}} />
                  </td>
                  <td style={{ padding:'5px 2px', textAlign:'center' }}>
                    {lineas.length>2 && <button type="button" onClick={()=>remLinea(i)} style={{ background:'none', border:'none', color:'#dc2626', cursor:'pointer', fontSize:'18px', lineHeight:1 }}>×</button>}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ borderTop:'2px solid var(--border)' }}>
                <td style={{ padding:'8px 6px' }}><button type="button" onClick={addLinea} style={btnSm()}>+ Línea</button></td>
                <td style={{ background:'rgba(88,86,214,0.05)', borderLeft:'1px solid rgba(88,86,214,0.2)' }}></td>
                <td style={{ padding:'6px 6px', textAlign:'right', fontSize:'12px', fontWeight:'600', color:'var(--text-muted)', background:'rgba(88,86,214,0.05)' }}>{hayTotRef ? Q(totalBase) : ''}</td>
                <td style={{ padding:'6px 6px', textAlign:'right', fontSize:'12px', fontWeight:'600', color:'#7c6ef0', background:'rgba(88,86,214,0.05)', borderRight:'1px solid rgba(88,86,214,0.2)' }}>{hayTotRef ? Q(totalIVA) : ''}</td>
                <td style={{ padding:'8px 6px', textAlign:'right', fontSize:'13px', fontWeight:'600' }}>{Q(totalDeb)}</td>
                <td style={{ padding:'8px 6px', textAlign:'right', fontSize:'13px', fontWeight:'600' }}>{Q(totalCre)}</td>
                <td style={{ padding:'8px 6px', textAlign:'center', fontSize:'16px' }}>
                  {totalDeb>0 && <span style={{ color: cuadra ? '#16a34a':'#dc2626' }}>{cuadra ? '✓':'✗'}</span>}
                </td>
              </tr>
            </tfoot>
          </table>
          {!cuadra && totalDeb>0 && <div style={{ fontSize:'11px', color:'#dc2626', marginTop:'4px' }}>Diferencia: {Q(Math.abs(totalDeb-totalCre))}</div>}
        </div>

        <div style={{ marginBottom:'12px' }}>
          <Field label="Descripción"><input value={form.descripcion} onChange={e=>setForm(f=>({...f,descripcion:e.target.value}))} placeholder="Descripción del asiento" style={inp()} required /></Field>
        </div>

        <div style={{ display:'flex', justifyContent:'flex-end', gap:'8px' }}>
          <button type="button" onClick={onClose} style={btn('secondary')}>Cancelar</button>
          <button type="submit" disabled={!cuadra||saving} style={{ ...btn(), opacity:(!cuadra||saving)?0.5:1 }}>
            {saving ? 'Guardando…' : mode==='new' ? 'Registrar asiento' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </Modal>
    {miniModal !== null && (
      <NuevaCuentaMiniModal
        userId={userId}
        empresaId={empresaId}
        cuentas={[...cuentas, ...cuentasAdicionales]}
        queryInicial={miniModal.query}
        onClose={() => setMiniModal(null)}
        onCreada={handleCuentaCreada}
      />
    )}
    </>
  )
}

// ── PARSERS SAT ──────────────────────────────────────────────────────────────

function colMapSAT(headers) {
  const m = {}
  headers.forEach((h, i) => { if (h) m[String(h).trim()] = i })
  return m
}

function fmtFechaSAT(raw) {
  if (!raw) return ''
  try { return new Date(raw).toLocaleDateString('es-GT', { day:'2-digit', month:'2-digit', year:'numeric' }) }
  catch { return String(raw) }
}

function parseVentasSAT(wb) {
  const ws = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(ws, { header:1, defval:'' })
  if (rows.length < 2) return { rows:[], meta:{} }
  const COL = colMapSAT(rows[0])
  const data = rows.slice(1)
    .filter(r => String(r[COL['Número del DTE']]||'').trim() !== '')
    .map((r, i) => {
    const anulado = String(r[COL['Marca de anulado']]||'').toLowerCase() === 'si'
    const tipoDTE = r[COL['Tipo de DTE (nombre)']] || ''
    const total   = parseFloat(r[COL['Gran Total (Moneda Original)']]) || 0
    const iva     = parseFloat(r[COL['IVA (monto de este impuesto)']]) || 0
    return {
      no: i+1, fecha: fmtFechaSAT(r[COL['Fecha de emisión']]),
      tipo_dte: tipoDTE, serie: r[COL['Serie']]||'', numero: r[COL['Número del DTE']]||'',
      nit: r[COL['ID del receptor']]||'', cliente: r[COL['Nombre completo del receptor']]||'',
      estado: anulado ? 'Anulado' : 'Vigente', servicios: total-iva, iva, total,
    }
  })
  return {
    rows: data,
    meta: { nit: rows[1]?.[COL['NIT del emisor']]||'', nombre: rows[1]?.[COL['Nombre completo del emisor']]||'' },
  }
}

function parseComprasSAT(wb) {
  const ws = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(ws, { header:1, defval:'' })
  if (rows.length < 2) return { rows:[], meta:{} }
  const COL = colMapSAT(rows[0])
  const data = rows.slice(1)
    .filter(r => String(r[COL['Número del DTE']]||'').trim() !== '')
    .map((r, i) => {
    const anulado = String(r[COL['Marca de anulado']]||'').toLowerCase() === 'si'
    const total   = parseFloat(r[COL['Gran Total (Moneda Original)']]) || 0
    const iva     = parseFloat(r[COL['IVA (monto de este impuesto)']]) || 0
    const idp     = parseFloat(r[COL['Petróleo (monto de este impuesto)']]) || 0
    const esComb  = idp > 0
    const neto    = esComb ? total-idp-iva : total-iva
    return {
      no: i+1, fecha: fmtFechaSAT(r[COL['Fecha de emisión']]),
      tipo_dte: r[COL['Tipo de DTE (nombre)']]||'', serie: r[COL['Serie']]||'',
      numero: r[COL['Número del DTE']]||'', nit: r[COL['NIT del emisor']]||'',
      proveedor: r[COL['Nombre completo del emisor']]||'',
      estado: anulado ? 'Anulado' : 'Vigente',
      combustibles: esComb ? neto : 0, compras: esComb ? 0 : neto, iva, idp, total,
    }
  })
  return {
    rows: data,
    meta: { nit: rows[1]?.[COL['ID del receptor']]||'', nombre: rows[1]?.[COL['Nombre completo del receptor']]||'' },
  }
}

function parseRetencionesSAT(wb) {
  // Formato SAT "Sistema Retenciones Web":
  // Fila 0: título, Fila 1: separador, Fila 2: período, Fila 3: NIT/Nombre retenido
  // Fila 4: total constancias, Fila 5: vacía, Fila 6: encabezados, Fila 7+: datos
  const ws = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(ws, { header:1, defval:'' })
  if (rows.length < 8) return { rows:[], meta:{} }

  // Metadata del retenido (la empresa)
  const nitRetenido    = String(rows[3]?.[1]||'').trim()
  const nombreRetenido = String(rows[3]?.[3]||'').trim()

  // Datos: columnas fijas (fila 6 = headers, fila 7+ = datos)
  // [0] NIT RETENEDOR  [1] NOMBRE RETENEDOR  [2] ESTADO CONSTANCIA
  // [3] CONSTANCIA     [4] FECHA EMISION      [5] TOTAL FACTURA
  // [6] IMPORTE NETO   [7] AFECTO RETENCIÓN   [8] TOTAL RETENCIÓN
  const data = rows.slice(7)
    .filter(r => String(r[3]||'').trim() !== '')
    .map((r, i) => ({
      no: i + 1,
      fecha: String(r[4]||'').trim(),
      numero: String(r[3]||'').trim(),
      nit: String(r[0]||'').trim(),
      nombre: String(r[1]||'').trim(),
      estado: String(r[2]||'').toUpperCase() === 'ANULADA' ? 'Anulado' : 'Vigente',
      base_retencion: parseFloat(r[7]||0) || 0,
      monto_retenido: parseFloat(r[8]||0) || 0,
      total: parseFloat(r[5]||0) || 0,
    }))

  return {
    rows: data,
    meta: { nit: nitRetenido, nombre: nombreRetenido },
  }
}

// ── MÓDULO SAT: LIBRO DE VENTAS / COMPRAS (desde archivos SAT, guardado en Supabase) ──

const NCR_SAT = new Set(['NCRE','NAB','NCR'])

function LibroSATTab({ tipo, empresaId, userId, empresaNombre }) {
  const TABLE   = tipo === 'VENTA' ? 'conta_libro_ventas' : 'conta_libro_compras'
  const hoyAno  = new Date().getFullYear()
  const [ano, setAno]           = useState(hoyAno)
  const [mes, setMes]           = useState(null)
  const [rows, setRows]         = useState(null)   // null=cargando
  const [meta, setMeta]         = useState({})
  const [anosDisp, setAnosDisp] = useState([hoyAno])
  const [mesesDisp, setMesesDisp] = useState([])
  const [fechaFiltro, setFechaFiltro] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [err, setErr]           = useState('')
  const [archivoDisp, setArchivoDisp] = useState(false)
  const [dragging, setDragging] = useState(false)

  const BUCKET      = 'libros-sat'
  const storagePath = (y, m) => `${userId}/${empresaId}/${tipo.toLowerCase()}/${y}-${m}.xlsx`

  const loadPeriodos = useCallback(async () => {
    const { data } = await supabase.from(TABLE).select('ano,mes').eq('empresa_id', empresaId)
    if (data) {
      const anos = [...new Set(data.map(r=>r.ano))].sort((a,b)=>b-a)
      if (!anos.includes(hoyAno)) anos.unshift(hoyAno)
      setAnosDisp(anos)
      const meses = [...new Set(data.filter(r=>r.ano===ano).map(r=>r.mes))].sort((a,b)=>a-b)
      setMesesDisp(meses)
    }
  }, [TABLE, empresaId, ano, hoyAno])

  const loadRows = useCallback(async () => {
    if (!mes) { setRows([]); setArchivoDisp(false); return }
    setRows(null)
    const { data } = await supabase.from(TABLE).select('*')
      .eq('empresa_id', empresaId).eq('ano', ano).eq('mes', mes).order('no')
    if (data?.length) { setRows(data); setMeta({ nombre:data[0].meta_nombre, nit:data[0].meta_nit }) }
    else setRows([])
    const { data: sd } = await supabase.storage.from('libros-sat')
      .createSignedUrl(`${userId}/${empresaId}/${tipo.toLowerCase()}/${ano}-${mes}.xlsx`, 60)
    setArchivoDisp(!!sd?.signedUrl)
  }, [TABLE, empresaId, userId, tipo, ano, mes])

  useEffect(() => { loadPeriodos() }, [loadPeriodos])
  useEffect(() => { loadRows() }, [loadRows])

  const handleSetAno = (y) => { setAno(y); setMes(null); setFechaFiltro(null) }
  const handleSetMes = (m) => { setMes(mes===m ? null : m); setFechaFiltro(null) }
  const handleSetFecha = (f) => setFechaFiltro(fechaFiltro===f ? null : f)

  const handleFile = async (file) => {
    setUploading(true); setErr('')
    try {
      const buf    = await file.arrayBuffer()
      const wb     = XLSX.read(buf, { type:'array' })
      const parsed = tipo === 'VENTA' ? parseVentasSAT(wb) : parseComprasSAT(wb)
      if (!parsed.rows.length) { setErr('Sin registros en el archivo.'); return }
      const parts = (parsed.rows.find(r=>r.fecha)?.fecha||'').split('/')
      const dMes  = parts.length>=3 ? parseInt(parts[1]) : (mes||new Date().getMonth()+1)
      const dAno  = parts.length>=3 ? parseInt(parts[2]) : ano
      await supabase.from(TABLE).delete().eq('empresa_id',empresaId).eq('ano',dAno).eq('mes',dMes)
      const toInsert = parsed.rows.map(r => ({
        ...r, empresa_id:empresaId, user_id:userId,
        mes:dMes, ano:dAno, meta_nombre:parsed.meta.nombre||'', meta_nit:parsed.meta.nit||'',
      }))
      for (let i=0; i<toInsert.length; i+=200)
        await supabase.from(TABLE).insert(toInsert.slice(i,i+200))
      // Re-escribir como xlsx válido (el SAT exporta formato xls con extensión xlsx)
      const xlsxBuf = XLSX.write(wb, { bookType:'xlsx', type:'array' })
      const stoPath = `${userId}/${empresaId}/${tipo.toLowerCase()}/${dAno}-${dMes}.xlsx`
      await supabase.storage.from(BUCKET).remove([stoPath])
      await supabase.storage.from(BUCKET).upload(
        stoPath,
        new Blob([xlsxBuf], { type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        { upsert:true }
      )
      setArchivoDisp(true)
      setAno(dAno); setMes(dMes)
      await loadPeriodos()
      await loadRows()
    } catch(e) { setErr('Error: '+e.message) }
    finally { setUploading(false) }
  }

  const periodoLabel = mes ? `${MESES[mes-1]} ${ano}` : `Año ${ano}`
  const mesLabel     = mes ? `${MESES[mes-1]} de ${ano}` : `${ano}`

  // ── Totales ─────────────────────────────────────────────────────────────
  const totalesVenta = (rs) => {
    const vig = rs.filter(r=>r.estado==='Vigente')
    const sg  = r => NCR_SAT.has(r.tipo_dte) ? -1 : 1
    return {
      totServ:  vig.reduce((s,r)=>s+sg(r)*(r.servicios||0),0),
      totIVA:   vig.reduce((s,r)=>s+sg(r)*(r.iva||0),0),
      totTotal: vig.reduce((s,r)=>s+sg(r)*(r.total||0),0),
    }
  }
  const totalesCompra = (rs) => {
    const vig = rs.filter(r=>r.estado==='Vigente')
    return {
      totComb:  vig.reduce((s,r)=>s+(r.combustibles||0),0),
      totComp:  vig.reduce((s,r)=>s+(r.compras||0),0),
      totIDP:   vig.reduce((s,r)=>s+(r.idp||0),0),
      totIVA:   vig.reduce((s,r)=>s+(r.iva||0),0),
      totTotal: vig.reduce((s,r)=>s+(r.total||0),0),
    }
  }

  // ── Descarga archivo SAT original ────────────────────────────────────────
  const handleDownloadArchivo = async () => {
    const { data } = await supabase.storage.from(BUCKET)
      .createSignedUrl(`${userId}/${empresaId}/${tipo.toLowerCase()}/${ano}-${mes}.xlsx`, 300)
    if (!data?.signedUrl) return
    const a = document.createElement('a')
    a.href = data.signedUrl
    a.download = `libro-${tipo.toLowerCase()}-${ano}-${mes}.xlsx`
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
  }

  // ── PDF ─────────────────────────────────────────────────────────────────
  const handlePDF = () => {
    if (!rows?.length) return

    if (tipo === 'VENTA') {
      const sg  = r => NCR_SAT.has(r.tipo_dte) ? -1 : 1
      const vig = rows.filter(r => r.estado === 'Vigente')
      const totServ  = vig.reduce((s,r) => s + sg(r)*(r.servicios||0), 0)
      const totIVA   = vig.reduce((s,r) => s + sg(r)*(r.iva||0), 0)
      const totTotal = vig.reduce((s,r) => s + sg(r)*(r.total||0), 0)
      const fmt = v => Number(v||0).toLocaleString('es-GT', { minimumFractionDigits:2, maximumFractionDigits:2 })

      const w = window.open('', '_blank')
      w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Libro de Ventas — ${periodoLabel}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:8pt;color:#000;padding:12mm}
  .toolbar{position:fixed;top:10px;right:10px;display:flex;gap:8px;z-index:999}
  .toolbar button{padding:7px 14px;border:none;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer}
  .btn-print{background:#1a56db;color:#fff}
  .btn-close{background:#e5e7eb;color:#333}
  h1{text-align:center;font-size:11pt;font-weight:bold;margin-bottom:6px;text-transform:uppercase}
  .meta{margin-bottom:10px;font-size:8.5pt}
  .meta p{margin-bottom:2px}
  table{border-collapse:collapse;width:100%}
  th{background:#e8e8e8;font-weight:bold;font-size:7.5pt;padding:3px 5px;border:1px solid #666;text-align:center}
  td{font-size:7.5pt;padding:2px 5px;border:1px solid #ccc}
  td.r{text-align:right}
  tr.anulado td{color:#999}
  tr.ncre{background:#fffbeb}
  tfoot td{font-weight:bold;background:#f0f0f0;border:1px solid #666}
  .leyenda{margin-top:8px;font-size:7pt;color:#555}
  @media print{.toolbar{display:none}@page{size:landscape;margin:10mm}}
</style></head><body>
<div class="toolbar">
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
  <button class="btn-close" onclick="window.close()">✕ Cerrar</button>
</div>
<h1>LIBRO DE VENTAS Y SERVICIOS PRESTADOS</h1>
<div class="meta">
  <p><b>OPERACIÓN DEL MES:</b> ${mesLabel.toUpperCase()}</p>
  <p><b>NOMBRE O RAZÓN SOCIAL:</b> ${meta.nombre || ''}</p>
  <p><b>NIT:</b> ${meta.nit || ''}</p>
</div>
<table>
  <thead><tr>
    <th>No.</th><th>Fecha</th><th>Tip. Doc.</th><th>Serie</th><th>Número</th>
    <th>NIT</th><th>Nombre del Cliente</th><th>Estado</th>
    <th>P. Neto Servicios</th><th>IVA Débito Fiscal</th><th>Total c/IVA</th>
  </tr></thead>
  <tbody>
    ${rows.map(r => `<tr class="${r.estado==='Anulado'?'anulado':NCR_SAT.has(r.tipo_dte)?'ncre':''}">
      <td>${r.no}</td><td>${r.fecha}</td><td>${r.tipo_dte}</td><td>${r.serie}</td>
      <td>${r.numero}</td><td>${r.nit}</td><td>${r.cliente}</td><td>${r.estado}</td>
      <td class="r">${r.estado==='Anulado'?'–':fmt(r.servicios)}</td>
      <td class="r">${r.estado==='Anulado'?'–':fmt(r.iva)}</td>
      <td class="r">${fmt(r.total)}</td>
    </tr>`).join('')}
  </tbody>
  <tfoot><tr>
    <td colspan="8">TOTALES</td>
    <td class="r">${fmt(totServ)}</td>
    <td class="r">${fmt(totIVA)}</td>
    <td class="r">${fmt(totTotal)}</td>
  </tr></tfoot>
</table>
<div class="leyenda">FACT = Factura &nbsp;|&nbsp; NCRE = Nota de crédito &nbsp;|&nbsp; NAB = Nota de abono &nbsp;|&nbsp; FCAM = Factura cambiaria</div>
</body></html>`)
      w.document.close()
      return
    }

    // COMPRA: window.print()
    const { totComb, totComp, totIDP, totIVA, totTotal } = totalesCompra(rows)
    const fmt = v => Number(v||0).toLocaleString('es-GT', { minimumFractionDigits:2, maximumFractionDigits:2 })

    const w = window.open('', '_blank')
    w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Libro de Compras — ${periodoLabel}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:8pt;color:#000;padding:12mm}
  .toolbar{position:fixed;top:10px;right:10px;display:flex;gap:8px;z-index:999}
  .toolbar button{padding:7px 14px;border:none;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer}
  .btn-print{background:#1a56db;color:#fff}
  .btn-close{background:#e5e7eb;color:#333}
  h1{text-align:center;font-size:11pt;font-weight:bold;margin-bottom:6px;text-transform:uppercase}
  .meta{margin-bottom:10px;font-size:8.5pt}
  .meta p{margin-bottom:2px}
  table{border-collapse:collapse;width:100%}
  th{background:#e8e8e8;font-weight:bold;font-size:7.5pt;padding:3px 5px;border:1px solid #666;text-align:center}
  td{font-size:7.5pt;padding:2px 5px;border:1px solid #ccc}
  td.r{text-align:right}
  tr.anulado td{color:#999}
  tr.ncre{background:#fffbeb}
  tfoot td{font-weight:bold;background:#f0f0f0;border:1px solid #666}
  .leyenda{margin-top:8px;font-size:7pt;color:#555}
  @media print{.toolbar{display:none}@page{size:landscape;margin:10mm}}
</style></head><body>
<div class="toolbar">
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
  <button class="btn-close" onclick="window.close()">✕ Cerrar</button>
</div>
<h1>LIBRO DE COMPRAS Y SERVICIOS ADQUIRIDOS</h1>
<div class="meta">
  <p><b>OPERACIÓN DEL MES:</b> ${mesLabel.toUpperCase()}</p>
  <p><b>NOMBRE O RAZÓN SOCIAL:</b> ${meta.nombre || ''}</p>
  <p><b>NIT:</b> ${meta.nit || ''}</p>
</div>
<table>
  <thead><tr>
    <th>No.</th><th>Fecha</th><th>Tipo</th><th>Serie</th><th>Número</th>
    <th>NIT</th><th>Proveedor</th><th>Combustibles</th><th>Compras</th>
    <th>Servicios</th><th>IDP</th><th>Tasa Mun.</th><th>IVA</th><th>Total</th>
  </tr></thead>
  <tbody>
    ${rows.map(r => `<tr class="${r.estado==='Anulado'?'anulado':NCR_SAT.has(r.tipo_dte)?'ncre':''}">
      <td>${r.no}</td><td>${r.fecha}</td><td>${r.tipo_dte}</td><td>${r.serie}</td>
      <td>${r.numero}</td><td>${r.nit}</td><td>${r.proveedor}</td>
      <td class="r">${r.estado==='Anulado'?'–':fmt(r.combustibles)}</td>
      <td class="r">${r.estado==='Anulado'?'–':fmt(r.compras)}</td>
      <td class="r">–</td>
      <td class="r">${fmt(r.idp)}</td>
      <td class="r">0.00</td>
      <td class="r">${r.estado==='Anulado'?'–':fmt(r.iva)}</td>
      <td class="r">${fmt(r.total)}</td>
    </tr>`).join('')}
  </tbody>
  <tfoot><tr>
    <td colspan="7">TOTALES</td>
    <td class="r">${fmt(totComb)}</td>
    <td class="r">${fmt(totComp)}</td>
    <td>–</td>
    <td class="r">${fmt(totIDP)}</td>
    <td class="r">0.00</td>
    <td class="r">${fmt(totIVA)}</td>
    <td class="r">${fmt(totTotal)}</td>
  </tr></tfoot>
</table>
<div class="leyenda">FACT = Factura &nbsp;|&nbsp; FES = Factura Especial &nbsp;|&nbsp; NCRE = Nota de crédito &nbsp;|&nbsp; FCAM = Factura cambiaria</div>
</body></html>`)
    w.document.close()
  }

  // ── Render ───────────────────────────────────────────────────────────────
  const fechasDisp = rows?.length
    ? [...new Set(rows.map(r => r.fecha).filter(Boolean))].sort((a, b) => {
        const [da,ma,ya] = a.split('/'); const [db,mb,yb] = b.split('/')
        return `${ya}${ma}${da}` < `${yb}${mb}${db}` ? -1 : 1
      })
    : []
  const rowsVis  = fechaFiltro && rows?.length ? rows.filter(r => r.fecha === fechaFiltro) : (rows || [])
  const sinDatos = rows !== null && rows.length === 0

  return (
    <div
      onDragOver={e => { e.preventDefault(); if (!uploading) setDragging(true) }}
      onDragLeave={e => { e.preventDefault(); setDragging(false) }}
      onDrop={e => {
        e.preventDefault(); setDragging(false)
        if (uploading) return
        const file = e.dataTransfer.files?.[0]
        if (file) handleFile(file)
      }}
      style={{
        borderRadius:'12px',
        outline: dragging ? '2px dashed var(--accent-bright)' : 'none',
        outlineOffset: dragging ? '4px' : '0',
        background: dragging ? 'var(--accent-soft)' : 'transparent',
        transition:'background 0.15s, outline 0.15s',
      }}
    >
      {/* Selectores año/mes */}
      {anosDisp.length > 0 && (
        <div style={{ display:'flex', gap:'6px', marginBottom:'8px', flexWrap:'wrap' }}>
          {anosDisp.map(y => (
            <button key={y} onClick={()=>handleSetAno(y)} style={{
              padding:'5px 16px', borderRadius:'7px', border:'none', fontSize:'13px',
              fontWeight:ano===y?'700':'400',
              background:ano===y?'var(--accent)':'var(--inner-bg)',
              color:ano===y?'#fff':'var(--text-muted)', cursor:'pointer',
            }}>{y}</button>
          ))}
        </div>
      )}
      {mesesDisp.length > 0 && (
        <div style={{ display:'flex', gap:'5px', marginBottom:'8px', flexWrap:'wrap' }}>
          {mesesDisp.map(m => (
            <button key={m} onClick={()=>handleSetMes(m)} style={{
              padding:'4px 12px', borderRadius:'7px', border:'1px solid var(--border)', fontSize:'12px',
              fontWeight:mes===m?'700':'400',
              background:mes===m?'var(--accent-soft)':'transparent',
              color:mes===m?'var(--accent)':'var(--text-muted)', cursor:'pointer',
            }}>{MESES[m-1]}</button>
          ))}
        </div>
      )}
      {fechasDisp.length > 0 && (
        <div style={{ display:'flex', gap:'5px', marginBottom:'10px', flexWrap:'wrap', alignItems:'center' }}>
          <span style={{ fontSize:'11px', color:'var(--text-muted)', marginRight:'4px' }}>Fecha:</span>
          {fechasDisp.map(f => (
            <button key={f} onClick={()=>handleSetFecha(f)} style={{
              padding:'3px 10px', borderRadius:'6px', border:'1px solid var(--border)', fontSize:'11px',
              fontWeight:fechaFiltro===f?'700':'400',
              background:fechaFiltro===f?'var(--accent-soft)':'transparent',
              color:fechaFiltro===f?'var(--accent)':'var(--text-muted)', cursor:'pointer',
            }}>{f}</button>
          ))}
          {fechaFiltro && (
            <button onClick={()=>setFechaFiltro(null)} style={{
              padding:'3px 8px', borderRadius:'6px', border:'1px solid var(--border)', fontSize:'11px',
              background:'transparent', color:'var(--text-muted)', cursor:'pointer',
            }}>✕ Todas</button>
          )}
        </div>
      )}

      {err && <div style={{ marginBottom:'12px', padding:'10px 14px', background:'#fee2e2', borderRadius:'8px', border:'1px solid #fca5a5', fontSize:'13px', color:'#dc2626' }}>{err}</div>}

      {/* Zona de upload */}
      <div style={{ marginBottom:'16px', display:'flex', alignItems:'center', gap:'12px', flexWrap:'wrap' }}>
        <label style={{
          display:'inline-flex', alignItems:'center', gap:'8px', padding:'8px 16px',
          borderRadius:'8px', border: dragging ? '1.5px dashed var(--accent-bright)' : '1.5px dashed var(--accent)',
          cursor: uploading ? 'not-allowed':'pointer',
          background: dragging ? 'var(--accent)' : 'var(--accent-soft)',
          color: dragging ? '#fff' : 'var(--accent)', fontSize:'13px', fontWeight:'600',
          opacity: uploading ? 0.6 : 1,
        }}>
          <input type="file" accept=".xls,.xlsx" style={{ display:'none' }}
            disabled={uploading}
            onChange={e => e.target.files[0] && handleFile(e.target.files[0])} />
          {uploading ? 'Importando…' : dragging ? 'Suelta el archivo aquí' : (rows?.length ? '↑ Reemplazar datos SAT' : '↑ Cargar o arrastrar archivo SAT')}
        </label>
        {rows?.length > 0 && (
          <button onClick={handlePDF} style={{
            padding:'8px 16px', borderRadius:'8px', border:'1.5px solid var(--accent)',
            background:'transparent', color:'var(--accent)', fontWeight:'600', fontSize:'13px', cursor:'pointer',
          }}>Descargar PDF</button>
        )}
        {archivoDisp && (
          <button onClick={handleDownloadArchivo} style={{
            padding:'8px 16px', borderRadius:'8px', border:'1.5px solid #22c55e',
            background:'transparent', color:'#22c55e', fontWeight:'600', fontSize:'13px', cursor:'pointer',
          }}>↓ Archivo SAT</button>
        )}
        {rows?.length > 0 && (
          <span style={{ fontSize:'12px', color:'var(--text-muted)' }}>
            Período: <strong style={{ color:'var(--text-1)' }}>{periodoLabel}</strong>
            {fechaFiltro ? <> · <strong style={{ color:'var(--accent)' }}>{fechaFiltro}</strong></> : ''}
            {' '}— {rowsVis.length}{fechaFiltro ? ` de ${rows.length}` : ''} registros
          </span>
        )}
      </div>

      {/* Estado vacío */}
      {sinDatos && !mes && (
        <div style={{ padding:'48px', textAlign:'center', color: dragging?'var(--accent-bright)':'var(--text-muted)', fontSize:'13px', background:'var(--inner-bg)', borderRadius:'12px' }}>
          {dragging ? 'Suelta el archivo aquí' : 'Selecciona un mes o carga un archivo SAT para comenzar'}
        </div>
      )}
      {sinDatos && mes && (
        <div style={{ padding:'48px', textAlign:'center', color: dragging?'var(--accent-bright)':'var(--text-muted)', fontSize:'13px', background:'var(--inner-bg)', borderRadius:'12px' }}>
          {dragging ? 'Suelta el archivo aquí' : `Sin datos para ${MESES[mes-1]} ${ano}. Carga el archivo SAT del mes.`}
        </div>
      )}

      {/* Loading */}
      {rows === null && (
        <div style={{ padding:'48px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px' }}>Cargando…</div>
      )}

      {/* Tabla Ventas */}
      {tipo==='VENTA' && rows?.length > 0 && (() => {
        const { totServ, totIVA, totTotal } = totalesVenta(rowsVis)
        return (
          <div>
            {meta.nombre && (
              <div style={{ marginBottom:'10px', fontSize:'12px', color:'var(--text-muted)' }}>
                <strong style={{ color:'var(--text-1)' }}>{meta.nombre}</strong> · NIT: {meta.nit}
              </div>
            )}
            <div style={{ overflowX:'auto' }}>
              <table style={{ borderCollapse:'collapse', width:'100%', minWidth:'820px', background:'var(--card-bg)' }}>
                <thead>
                  <tr>{['No.','Fecha','Tipo','Serie','Número','NIT','Cliente','Estado','P.Neto Serv.','IVA Déb.','Total c/IVA'].map(h=>(
                    <th key={h} style={{ padding:'8px 10px', fontSize:'11px', fontWeight:'700', color:'var(--text-muted)', borderBottom:'1px solid var(--border)', textAlign: ['P.Neto Serv.','IVA Déb.','Total c/IVA'].includes(h)?'right':'left', whiteSpace:'nowrap' }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {rowsVis.map((r,i) => (
                    <tr key={r.id} style={{ background: r.estado==='Anulado'?'rgba(220,38,38,0.04)': i%2===0?'transparent':'var(--inner-bg)', borderBottom:'1px solid var(--border)' }}>
                      <td style={{ padding:'7px 10px', fontSize:'12px', color:'var(--text-muted)' }}>{r.no}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', whiteSpace:'nowrap' }}>{r.fecha}</td>
                      <td style={{ padding:'7px 10px' }}><span style={{ padding:'2px 8px', borderRadius:'5px', fontSize:'11px', fontWeight:'700', background: NCR_SAT.has(r.tipo_dte)?'rgba(234,179,8,0.15)':'rgba(88,86,214,0.12)', color: NCR_SAT.has(r.tipo_dte)?'#ca8a04':'var(--accent)' }}>{r.tipo_dte}</span></td>
                      <td style={{ padding:'7px 10px', fontSize:'11px', color:'var(--text-muted)', fontFamily:'monospace' }}>{r.serie}</td>
                      <td style={{ padding:'7px 10px', fontSize:'11px', fontFamily:'monospace' }}>{r.numero}</td>
                      <td style={{ padding:'7px 10px', fontSize:'11px', color:'var(--text-muted)' }}>{r.nit}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', maxWidth:'200px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.cliente}</td>
                      <td style={{ padding:'7px 10px' }}><span style={{ padding:'2px 8px', borderRadius:'5px', fontSize:'11px', fontWeight:'600', background: r.estado==='Anulado'?'rgba(220,38,38,0.1)':'rgba(22,163,74,0.1)', color: r.estado==='Anulado'?'#dc2626':'#16a34a' }}>{r.estado}</span></td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace' }}>{r.estado==='Anulado'?'–':Q(r.servicios)}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace' }}>{r.estado==='Anulado'?'–':Q(r.iva)}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace', fontWeight:'600' }}>{r.estado==='Anulado'?'–':Q(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop:'2px solid var(--border)', background:'var(--inner-bg)' }}>
                    <td colSpan={8} style={{ padding:'8px 10px', fontSize:'12px', fontWeight:'700', color:'var(--text-muted)' }}>TOTALES</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace' }}>{Q(totServ)}</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace' }}>{Q(totIVA)}</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace' }}>{Q(totTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div style={{ marginTop:'10px', display:'flex', gap:'16px', flexWrap:'wrap' }}>
              {['FACT = Factura','NCRE = Nota de crédito','NAB = Nota de abono','FCAM = Factura cambiaria'].map(l=>(
                <span key={l} style={{ fontSize:'10px', color:'var(--text-muted)' }}>{l}</span>
              ))}
            </div>
          </div>
        )
      })()}

      {/* Tabla Compras */}
      {tipo==='COMPRA' && rows?.length > 0 && (() => {
        const { totComb, totComp, totIVA, totTotal } = totalesCompra(rowsVis)
        return (
          <div>
            {meta.nombre && (
              <div style={{ marginBottom:'10px', fontSize:'12px', color:'var(--text-muted)' }}>
                <strong style={{ color:'var(--text-1)' }}>{meta.nombre}</strong> · NIT: {meta.nit}
              </div>
            )}
            <div style={{ overflowX:'auto' }}>
              <table style={{ borderCollapse:'collapse', width:'100%', minWidth:'900px', background:'var(--card-bg)' }}>
                <thead>
                  <tr>{['No.','Fecha','Tipo','Serie','Número','NIT','Proveedor','Estado','Combustibles','Compras','IVA CF','Total'].map(h=>(
                    <th key={h} style={{ padding:'8px 10px', fontSize:'11px', fontWeight:'700', color:'var(--text-muted)', borderBottom:'1px solid var(--border)', textAlign:['Combustibles','Compras','IVA CF','Total'].includes(h)?'right':'left', whiteSpace:'nowrap' }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {rowsVis.map((r,i) => (
                    <tr key={r.id} style={{ background: r.estado==='Anulado'?'rgba(220,38,38,0.04)': i%2===0?'transparent':'var(--inner-bg)', borderBottom:'1px solid var(--border)' }}>
                      <td style={{ padding:'7px 10px', fontSize:'12px', color:'var(--text-muted)' }}>{r.no}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', whiteSpace:'nowrap' }}>{r.fecha}</td>
                      <td style={{ padding:'7px 10px' }}><span style={{ padding:'2px 8px', borderRadius:'5px', fontSize:'11px', fontWeight:'700', background:'rgba(88,86,214,0.12)', color:'var(--accent)' }}>{r.tipo_dte}</span></td>
                      <td style={{ padding:'7px 10px', fontSize:'11px', color:'var(--text-muted)', fontFamily:'monospace' }}>{r.serie}</td>
                      <td style={{ padding:'7px 10px', fontSize:'11px', fontFamily:'monospace' }}>{r.numero}</td>
                      <td style={{ padding:'7px 10px', fontSize:'11px', color:'var(--text-muted)' }}>{r.nit}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', maxWidth:'200px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.proveedor}</td>
                      <td style={{ padding:'7px 10px' }}><span style={{ padding:'2px 8px', borderRadius:'5px', fontSize:'11px', fontWeight:'600', background: r.estado==='Anulado'?'rgba(220,38,38,0.1)':'rgba(22,163,74,0.1)', color: r.estado==='Anulado'?'#dc2626':'#16a34a' }}>{r.estado}</span></td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace' }}>{r.estado==='Anulado'?'–':Q(r.combustibles)}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace' }}>{r.estado==='Anulado'?'–':Q(r.compras)}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace' }}>{r.estado==='Anulado'?'–':Q(r.iva)}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace', fontWeight:'600' }}>{r.estado==='Anulado'?'–':Q(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop:'2px solid var(--border)', background:'var(--inner-bg)' }}>
                    <td colSpan={8} style={{ padding:'8px 10px', fontSize:'12px', fontWeight:'700', color:'var(--text-muted)' }}>TOTALES</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace' }}>{Q(totComb)}</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace' }}>{Q(totComp)}</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace' }}>{Q(totIVA)}</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace' }}>{Q(totTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )
      })()}
    </div>
  )
}

// ── MÓDULO SAT: LIBRO DE RETENCIONES ────────────────────────────────────────

function LibroRetencionesTab({ empresaId, userId, empresaNombre }) {
  const TABLE = 'conta_retenciones'
  const hoyAno = new Date().getFullYear()
  const [ano, setAno]             = useState(hoyAno)
  const [mes, setMes]             = useState(null)
  const [rows, setRows]           = useState(null)
  const [meta, setMeta]           = useState({})
  const [anosDisp, setAnosDisp]   = useState([hoyAno])
  const [mesesDisp, setMesesDisp] = useState([])
  const [uploading, setUploading] = useState(false)
  const [err, setErr]             = useState('')
  const [archivoDisp, setArchivoDisp] = useState(false)

  const BUCKET      = 'libros-sat'
  const storagePath = (y, m) => `${userId}/${empresaId}/retenciones/${y}-${m}.xlsx`

  const loadPeriodos = useCallback(async () => {
    const { data } = await supabase.from(TABLE).select('ano,mes').eq('empresa_id', empresaId)
    if (data) {
      const anos = [...new Set(data.map(r=>r.ano))].sort((a,b)=>b-a)
      if (!anos.includes(hoyAno)) anos.unshift(hoyAno)
      setAnosDisp(anos)
      const meses = [...new Set(data.filter(r=>r.ano===ano).map(r=>r.mes))].sort((a,b)=>a-b)
      setMesesDisp(meses)
    }
  }, [TABLE, empresaId, ano, hoyAno])

  const loadRows = useCallback(async () => {
    if (!mes) { setRows([]); setArchivoDisp(false); return }
    setRows(null)
    const { data } = await supabase.from(TABLE).select('*')
      .eq('empresa_id', empresaId).eq('ano', ano).eq('mes', mes).order('no')
    if (data?.length) { setRows(data); setMeta({ nombre:data[0].meta_nombre, nit:data[0].meta_nit }) }
    else setRows([])
    const { data: sd } = await supabase.storage.from('libros-sat')
      .createSignedUrl(storagePath(ano, mes), 60)
    setArchivoDisp(!!sd?.signedUrl)
  }, [TABLE, empresaId, userId, ano, mes])

  useEffect(() => { loadPeriodos() }, [loadPeriodos])
  useEffect(() => { loadRows() }, [loadRows])

  const handleSetAno = (y) => { setAno(y); setMes(null) }
  const handleSetMes = (m) => setMes(mes===m ? null : m)

  const handleFile = async (file) => {
    setUploading(true); setErr('')
    try {
      const buf    = await file.arrayBuffer()
      const wb     = XLSX.read(buf, { type:'array' })
      const parsed = parseRetencionesSAT(wb)
      if (!parsed.rows.length) { setErr('Sin registros en el archivo.'); return }
      // Fecha de datos: DD/MM/YYYY → parts[1]=mes, parts[2]=año
      const parts = (parsed.rows.find(r=>r.fecha)?.fecha||'').split('/')
      const dMes  = parts.length>=3 ? parseInt(parts[1]) : (mes||new Date().getMonth()+1)
      const dAno  = parts.length>=3 ? parseInt(parts[2]) : ano
      await supabase.from(TABLE).delete().eq('empresa_id',empresaId).eq('ano',dAno).eq('mes',dMes)
      const toInsert = parsed.rows.map(r => ({
        ...r, empresa_id:empresaId, user_id:userId,
        mes:dMes, ano:dAno, meta_nombre:parsed.meta.nombre||'', meta_nit:parsed.meta.nit||'',
      }))
      for (let i=0; i<toInsert.length; i+=200)
        await supabase.from(TABLE).insert(toInsert.slice(i,i+200))
      const xlsxBuf = XLSX.write(wb, { bookType:'xlsx', type:'array' })
      const stoPath = storagePath(dAno, dMes)
      await supabase.storage.from(BUCKET).remove([stoPath])
      await supabase.storage.from(BUCKET).upload(
        stoPath,
        new Blob([xlsxBuf], { type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        { upsert:true }
      )
      setArchivoDisp(true)
      setAno(dAno); setMes(dMes)
      await loadPeriodos()
      await loadRows()
    } catch(e) { setErr('Error: '+e.message) }
    finally { setUploading(false) }
  }

  const periodoLabel = mes ? `${MESES[mes-1]} ${ano}` : `Año ${ano}`
  const mesLabel     = mes ? `${MESES[mes-1]} de ${ano}` : `${ano}`

  const totales = (rs) => {
    const vig = rs.filter(r => r.estado === 'Vigente')
    return {
      totBase:  vig.reduce((s,r)=>s+(r.base_retencion||0),0),
      totMonto: vig.reduce((s,r)=>s+(r.monto_retenido||0),0),
      totTotal: vig.reduce((s,r)=>s+(r.total||0),0),
    }
  }

  const handleDownloadArchivo = async () => {
    const { data } = await supabase.storage.from(BUCKET)
      .createSignedUrl(storagePath(ano, mes), 300)
    if (!data?.signedUrl) return
    const a = document.createElement('a')
    a.href = data.signedUrl
    a.download = `retenciones-${ano}-${mes}.xlsx`
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
  }

  const handlePDF = () => {
    if (!rows?.length) return
    const { totBase, totMonto, totTotal } = totales(rows)
    const fmt = v => Number(v||0).toLocaleString('es-GT', { minimumFractionDigits:2, maximumFractionDigits:2 })
    const w = window.open('', '_blank')
    w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Libro de Retenciones IVA — ${periodoLabel}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:8pt;color:#000;padding:12mm}
  .toolbar{position:fixed;top:10px;right:10px;display:flex;gap:8px;z-index:999}
  .toolbar button{padding:7px 14px;border:none;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer}
  .btn-print{background:#1a56db;color:#fff}
  .btn-close{background:#e5e7eb;color:#333}
  h1{text-align:center;font-size:11pt;font-weight:bold;margin-bottom:6px;text-transform:uppercase}
  .meta{margin-bottom:10px;font-size:8.5pt}
  .meta p{margin-bottom:2px}
  table{border-collapse:collapse;width:100%}
  th{background:#e8e8e8;font-weight:bold;font-size:7.5pt;padding:3px 5px;border:1px solid #666;text-align:center}
  td{font-size:7.5pt;padding:2px 5px;border:1px solid #ccc}
  td.r{text-align:right}
  tr.anulado td{color:#999}
  tfoot td{font-weight:bold;background:#f0f0f0;border:1px solid #666}
  @media print{.toolbar{display:none}@page{size:landscape;margin:10mm}}
</style></head><body>
<div class="toolbar">
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
  <button class="btn-close" onclick="window.close()">✕ Cerrar</button>
</div>
<h1>CONSTANCIAS DE RETENCIÓN DE IVA — CONTRIBUYENTE RETENIDO</h1>
<div class="meta">
  <p><b>PERÍODO:</b> ${mesLabel.toUpperCase()}</p>
  <p><b>NOMBRE DEL RETENIDO:</b> ${meta.nombre || ''}</p>
  <p><b>NIT RETENIDO:</b> ${meta.nit || ''}</p>
</div>
<table>
  <thead><tr>
    <th>No.</th><th>Fecha Emisión</th><th>Constancia</th>
    <th>NIT Retenedor</th><th>Nombre Retenedor</th><th>Estado</th>
    <th>Afecto Retención</th><th>Total Retención</th><th>Total Factura</th>
  </tr></thead>
  <tbody>
    ${rows.map(r => `<tr class="${r.estado==='Anulado'?'anulado':''}">
      <td>${r.no}</td><td>${r.fecha}</td><td>${r.numero}</td>
      <td>${r.nit}</td><td>${r.nombre}</td><td>${r.estado}</td>
      <td class="r">${r.estado==='Anulado'?'–':fmt(r.base_retencion)}</td>
      <td class="r">${r.estado==='Anulado'?'–':fmt(r.monto_retenido)}</td>
      <td class="r">${fmt(r.total)}</td>
    </tr>`).join('')}
  </tbody>
  <tfoot><tr>
    <td colspan="6">TOTALES</td>
    <td class="r">${fmt(totBase)}</td>
    <td class="r">${fmt(totMonto)}</td>
    <td class="r">${fmt(totTotal)}</td>
  </tr></tfoot>
</table>
</body></html>`)
    w.document.close()
  }

  const sinDatos = rows !== null && rows.length === 0

  return (
    <div>
      {anosDisp.length > 0 && (
        <div style={{ display:'flex', gap:'6px', marginBottom:'8px', flexWrap:'wrap' }}>
          {anosDisp.map(y => (
            <button key={y} onClick={()=>handleSetAno(y)} style={{
              padding:'5px 16px', borderRadius:'7px', border:'none', fontSize:'13px',
              fontWeight:ano===y?'700':'400',
              background:ano===y?'var(--accent)':'var(--inner-bg)',
              color:ano===y?'#fff':'var(--text-muted)', cursor:'pointer',
            }}>{y}</button>
          ))}
        </div>
      )}
      {mesesDisp.length > 0 && (
        <div style={{ display:'flex', gap:'5px', marginBottom:'10px', flexWrap:'wrap' }}>
          {mesesDisp.map(m => (
            <button key={m} onClick={()=>handleSetMes(m)} style={{
              padding:'4px 12px', borderRadius:'7px', border:'1px solid var(--border)', fontSize:'12px',
              fontWeight:mes===m?'700':'400',
              background:mes===m?'var(--accent-soft)':'transparent',
              color:mes===m?'var(--accent)':'var(--text-muted)', cursor:'pointer',
            }}>{MESES[m-1]}</button>
          ))}
        </div>
      )}

      {err && <div style={{ marginBottom:'12px', padding:'10px 14px', background:'#fee2e2', borderRadius:'8px', border:'1px solid #fca5a5', fontSize:'13px', color:'#dc2626' }}>{err}</div>}

      <div style={{ marginBottom:'16px', display:'flex', alignItems:'center', gap:'12px', flexWrap:'wrap' }}>
        <label style={{
          display:'inline-flex', alignItems:'center', gap:'8px', padding:'8px 16px',
          borderRadius:'8px', border:'1.5px dashed var(--accent)', cursor: uploading ? 'not-allowed':'pointer',
          background:'var(--accent-soft)', color:'var(--accent)', fontSize:'13px', fontWeight:'600',
          opacity: uploading ? 0.6 : 1,
        }}>
          <input type="file" accept=".xls,.xlsx" style={{ display:'none' }}
            disabled={uploading}
            onChange={e => e.target.files[0] && handleFile(e.target.files[0])} />
          {uploading ? 'Importando…' : (rows?.length ? '↑ Reemplazar datos SAT' : '↑ Cargar archivo SAT')}
        </label>
        {rows?.length > 0 && (
          <button onClick={handlePDF} style={{
            padding:'8px 16px', borderRadius:'8px', border:'1.5px solid var(--accent)',
            background:'transparent', color:'var(--accent)', fontWeight:'600', fontSize:'13px', cursor:'pointer',
          }}>Descargar PDF</button>
        )}
        {archivoDisp && (
          <button onClick={handleDownloadArchivo} style={{
            padding:'8px 16px', borderRadius:'8px', border:'1.5px solid #22c55e',
            background:'transparent', color:'#22c55e', fontWeight:'600', fontSize:'13px', cursor:'pointer',
          }}>↓ Archivo SAT</button>
        )}
        {rows?.length > 0 && (
          <span style={{ fontSize:'12px', color:'var(--text-muted)' }}>
            Período: <strong style={{ color:'var(--text-1)' }}>{periodoLabel}</strong> — {rows.length} registros
          </span>
        )}
      </div>

      {sinDatos && !mes && (
        <div style={{ padding:'48px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px', background:'var(--inner-bg)', borderRadius:'12px' }}>
          Selecciona un mes o carga un archivo SAT para comenzar
        </div>
      )}
      {sinDatos && mes && (
        <div style={{ padding:'48px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px', background:'var(--inner-bg)', borderRadius:'12px' }}>
          Sin datos para {MESES[mes-1]} {ano}. Carga el archivo SAT del mes.
        </div>
      )}
      {rows === null && (
        <div style={{ padding:'48px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px' }}>Cargando…</div>
      )}

      {rows?.length > 0 && (() => {
        const { totBase, totMonto, totTotal } = totales(rows)
        return (
          <div>
            {meta.nombre && (
              <div style={{ marginBottom:'10px', fontSize:'12px', color:'var(--text-muted)' }}>
                <strong style={{ color:'var(--text-1)' }}>{meta.nombre}</strong> · NIT: {meta.nit}
              </div>
            )}
            <div style={{ overflowX:'auto' }}>
              <table style={{ borderCollapse:'collapse', width:'100%', minWidth:'820px', background:'var(--card-bg)' }}>
                <thead>
                  <tr>{['No.','Fecha','Constancia','NIT Retenedor','Nombre Retenedor','Estado','Afecto Retención','Total Retención','Total Factura'].map(h=>(
                    <th key={h} style={{ padding:'8px 10px', fontSize:'11px', fontWeight:'700', color:'var(--text-muted)', borderBottom:'1px solid var(--border)', textAlign:['Afecto Retención','Total Retención','Total Factura'].includes(h)?'right':'left', whiteSpace:'nowrap' }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {rows.map((r,i) => (
                    <tr key={r.id} style={{ background: r.estado==='Anulado'?'rgba(220,38,38,0.04)': i%2===0?'transparent':'var(--inner-bg)', borderBottom:'1px solid var(--border)' }}>
                      <td style={{ padding:'7px 10px', fontSize:'12px', color:'var(--text-muted)' }}>{r.no}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', whiteSpace:'nowrap' }}>{r.fecha}</td>
                      <td style={{ padding:'7px 10px', fontSize:'11px', fontFamily:'monospace', color:'var(--text-muted)' }}>{r.numero}</td>
                      <td style={{ padding:'7px 10px', fontSize:'11px', color:'var(--text-muted)' }}>{r.nit}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', maxWidth:'220px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.nombre}</td>
                      <td style={{ padding:'7px 10px' }}><span style={{ padding:'2px 8px', borderRadius:'5px', fontSize:'11px', fontWeight:'600', background: r.estado==='Anulado'?'rgba(220,38,38,0.1)':'rgba(22,163,74,0.1)', color: r.estado==='Anulado'?'#dc2626':'#16a34a' }}>{r.estado}</span></td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace' }}>{r.estado==='Anulado'?'–':Q(r.base_retencion)}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace', fontWeight:'600', color:'var(--accent)' }}>{r.estado==='Anulado'?'–':Q(r.monto_retenido)}</td>
                      <td style={{ padding:'7px 10px', fontSize:'12px', textAlign:'right', fontFamily:'monospace' }}>{r.estado==='Anulado'?'–':Q(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop:'2px solid var(--border)', background:'var(--inner-bg)' }}>
                    <td colSpan={6} style={{ padding:'8px 10px', fontSize:'12px', fontWeight:'700', color:'var(--text-muted)' }}>TOTALES</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace' }}>{Q(totBase)}</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace', color:'var(--accent)' }}>{Q(totMonto)}</td>
                    <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontFamily:'monospace' }}>{Q(totTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )
      })()}
    </div>
  )
}

// ── MÓDULOS 3 Y 4: LIBRO DE VENTAS / COMPRAS (legacy — ya no se usan) ────────

function LibroTab({ tipo, asientos }) {
  const _hoyY = new Date().getFullYear()
  const _anos = [...new Set(asientos.map(a => new Date(a.fecha+'T00:00:00').getFullYear()))].sort((a,b)=>b-a)
  const [year, setYear] = useState(() => _anos.includes(_hoyY) ? _hoyY : (_anos[0] || _hoyY))
  const [mes, setMes]   = useState(null)
  const handleSetYear = (y) => { setYear(y); setMes(null) }
  const handleSetMes  = (m) => setMes(mes===m ? null : m)
  const mesesDisp = [...new Set(asientos.filter(a => a.tipo===tipo && new Date(a.fecha+'T00:00:00').getFullYear()===year).map(a => new Date(a.fecha+'T00:00:00').getMonth()+1))].sort((a,b)=>a-b)
  const periodoLabel = mes !== null ? `${MESES[mes-1]} ${year}` : `Año ${year}`

  const rows = asientos
    .filter(a => a.tipo===tipo && a.estado==='ACTIVO' && (()=>{ const d=new Date(a.fecha+'T00:00:00'); return d.getFullYear()===year && (mes===null || d.getMonth()+1===mes) })())
    .sort((a,b)=>a.fecha.localeCompare(b.fecha))

  const totBase  = rows.reduce((s,a)=>s+(a.base_imponible||0),0)
  const totIva   = rows.reduce((s,a)=>s+(a.iva||0),0)
  const totTotal = rows.reduce((s,a)=>s+(a.total||0),0)

  return (
    <div>
      <div style={{ marginBottom:'20px' }}>
        {_anos.length > 0 && <div style={{ display:'flex', gap:'6px', marginBottom:'8px', flexWrap:'wrap' }}>
          {_anos.map(y => <button key={y} onClick={()=>handleSetYear(y)} style={{ padding:'5px 16px', borderRadius:'7px', border:'none', fontSize:'13px', fontWeight:year===y?'700':'400', background:year===y?'var(--accent)':'var(--inner-bg)', color:year===y?'#fff':'var(--text-muted)', cursor:'pointer' }}>{y}</button>)}
        </div>}
        {mesesDisp.length > 0 && <div style={{ display:'flex', gap:'5px', marginBottom:'10px', flexWrap:'wrap' }}>
          {mesesDisp.map(m => <button key={m} onClick={()=>handleSetMes(m)} style={{ padding:'4px 12px', borderRadius:'7px', border:'1px solid var(--border)', fontSize:'12px', fontWeight:mes===m?'700':'400', background:mes===m?'var(--accent-soft)':'transparent', color:mes===m?'var(--accent)':'var(--text-muted)', cursor:'pointer' }}>{MESES[m-1]}</button>)}
        </div>}
        <div style={{ display:'flex', alignItems:'center', gap:'10px', flexWrap:'wrap' }}>
          <span style={{ fontSize:'13px', color:'var(--text-muted)' }}>Período: <strong style={{ color:'var(--text-1)' }}>{periodoLabel}</strong> — {rows.length} registros</span>
          <div style={{ marginLeft:'auto' }}>
            <button onClick={() => {
              const titulo = tipo==='VENTA' ? 'Libro de Ventas' : 'Libro de Compras'
              const doc = initPDF(`${titulo} — ${periodoLabel}`, `${rows.length} registros`)
            autoTable(doc, {
              startY: 36,
              head: [['#','Fecha','Descripción','No. Factura','NIT','Base Imponible','IVA 12%','Total']],
              body: [
                ...rows.map((a,i) => [i+1, a.fecha, a.descripcion, a.no_factura||'–', a.nit||'–', Qp(a.base_imponible), Qp(a.iva), Qp(a.total)]),
                ['','','','','TOTALES', Qp(totBase), Qp(totIva), Qp(totTotal)],
              ],
              headStyles: { fillColor:[88,86,214], fontSize:8 },
              bodyStyles: { fontSize:8 },
              columnStyles: { 5:{halign:'right'}, 6:{halign:'right'}, 7:{halign:'right'} },
            })
              doc.save(`${tipo.toLowerCase()}-${periodoLabel.toLowerCase().replace(' ','-')}.pdf`)
            }} style={{ padding:'7px 14px', borderRadius:'8px', border:'1.5px solid var(--accent)', background:'transparent', color:'var(--accent)', fontWeight:'600', fontSize:'12px', cursor:'pointer' }}>Descargar PDF</button>
          </div>
        </div>
      </div>
      <table style={{ width:'100%', borderCollapse:'collapse' }}>
        <thead>
          <tr style={{ borderBottom:'1px solid var(--border)' }}>
            {['#','Fecha','Descripción','No. Factura','NIT','Base Imponible','IVA 12%','Total'].map(h=><th key={h} style={th()}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.length===0 && <tr><td colSpan={8} style={{ padding:'36px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px' }}>Sin registros en este período</td></tr>}
          {rows.map((a,i)=>(
            <tr key={a.id} style={{ borderBottom:'1px solid var(--border)' }}>
              <td style={{ padding:'8px 10px', fontSize:'12px', color:'var(--text-muted)' }}>{i+1}</td>
              <td style={{ padding:'8px 10px', fontSize:'12px', whiteSpace:'nowrap' }}>{a.fecha}</td>
              <td style={{ padding:'8px 10px', fontSize:'13px' }}>{a.descripcion}</td>
              <td style={{ padding:'8px 10px', fontSize:'12px', color:'var(--text-muted)' }}>{a.no_factura||'–'}</td>
              <td style={{ padding:'8px 10px', fontSize:'12px', color:'var(--text-muted)' }}>{a.nit||'–'}</td>
              <td style={{ padding:'8px 10px', fontSize:'13px', textAlign:'right', fontVariantNumeric:'tabular-nums' }}>{Q(a.base_imponible)}</td>
              <td style={{ padding:'8px 10px', fontSize:'13px', textAlign:'right', fontVariantNumeric:'tabular-nums' }}>{Q(a.iva)}</td>
              <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'600', textAlign:'right', fontVariantNumeric:'tabular-nums' }}>{Q(a.total)}</td>
            </tr>
          ))}
        </tbody>
        {rows.length>0 && (
          <tfoot>
            <tr style={{ borderTop:'2px solid var(--border)', background:'var(--inner-bg)' }}>
              <td colSpan={5} style={{ padding:'8px 10px', fontSize:'12px', fontWeight:'700', color:'var(--text-muted)' }}>TOTALES</td>
              <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right' }}>{Q(totBase)}</td>
              <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right' }}>{Q(totIva)}</td>
              <td style={{ padding:'8px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right' }}>{Q(totTotal)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

// ── MÓDULO 5: LIBRO MAYOR ────────────────────────────────────────────────────

const MESES_ES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

function MayorTab({ cuentas, asientos, empresaNombre = '' }) {
  const [expanded, setExpanded] = useState(null)
  const todosActivos = asientos.filter(a => a.estado==='ACTIVO')

  // Selectores de período
  const anos = [...new Set(todosActivos.map(a => new Date(a.fecha+'T00:00:00').getFullYear()))].sort((a,b)=>b-a)
  const hoy  = new Date().getFullYear()
  const [ano, setAno] = useState(() => anos.includes(hoy) ? hoy : (anos[0] || hoy))
  const [mes, setMes] = useState(null) // null = todo el año

  const handleSetAno = (y) => { setAno(y); setMes(null); setExpanded(null) }
  const handleSetMes = (m) => { setMes(mes===m ? null : m); setExpanded(null) }

  const mesesDisponibles = [...new Set(
    todosActivos
      .filter(a => new Date(a.fecha+'T00:00:00').getFullYear()===ano)
      .map(a => new Date(a.fecha+'T00:00:00').getMonth()+1)
  )].sort((a,b)=>a-b)

  // Asientos del período seleccionado
  const periodoActivos = todosActivos.filter(a => {
    const d = new Date(a.fecha+'T00:00:00')
    if (d.getFullYear() !== ano) return false
    if (mes !== null && d.getMonth()+1 !== mes) return false
    return true
  })

  // Asientos anteriores al período (para saldo inicial)
  const previosActivos = todosActivos.filter(a => {
    const d = new Date(a.fecha+'T00:00:00')
    if (mes !== null) return d.getFullYear() < ano || (d.getFullYear()===ano && d.getMonth()+1 < mes)
    return d.getFullYear() < ano
  })

  // Construir mapa: saldo inicial + movimientos del período
  const map = {}
  cuentas.forEach(c => { map[c.id] = { cuenta:c, deb:0, cre:0, movs:[], saldoIni:0 } })

  previosActivos.forEach(a => {
    ;(a.conta_lineas||[]).forEach(l => {
      if (!map[l.cuenta_id]) return
      const factor = ['ACTIVO','GASTO'].includes(map[l.cuenta_id].cuenta.tipo) ? 1 : -1
      map[l.cuenta_id].saldoIni += factor * ((parseFloat(l.debito)||0) - (parseFloat(l.credito)||0))
    })
  })

  periodoActivos.forEach(a => {
    const docRef = a.no_factura || (a.tipo==='VENTA' ? 'PV' : a.tipo==='COMPRA' ? 'PC' : 'PG')
    ;(a.conta_lineas||[]).forEach(l => {
      if (!map[l.cuenta_id]) return
      map[l.cuenta_id].deb += parseFloat(l.debito)||0
      map[l.cuenta_id].cre += parseFloat(l.credito)||0
      map[l.cuenta_id].movs.push({ fecha:a.fecha, desc:a.descripcion, deb:parseFloat(l.debito)||0, cre:parseFloat(l.credito)||0, doc:docRef })
    })
  })

  const rows = Object.values(map)
    .filter(r => r.deb>0 || r.cre>0 || r.saldoIni!==0)
    .sort((a,b) => a.cuenta.codigo.localeCompare(b.cuenta.codigo))

  const getSaldo    = (r) => r.saldoIni + (['ACTIVO','GASTO'].includes(r.cuenta.tipo) ? r.deb-r.cre : r.cre-r.deb)
  const getSaldoRun = (cuenta, saldoIni, movsSorted, idx) => {
    let s = saldoIni
    const factor = ['ACTIVO','GASTO'].includes(cuenta.tipo) ? 1 : -1
    for (let i = 0; i <= idx; i++) s += factor * (movsSorted[i].deb - movsSorted[i].cre)
    return s
  }
  const lastDate = (movs) => { const fs = movs.filter(m=>m.fecha).map(m=>m.fecha).sort(); return fs[fs.length-1]||'' }
  const fmtDate  = (d) => d ? new Date(d+'T00:00:00').toLocaleDateString('es-GT',{day:'2-digit',month:'2-digit',year:'numeric'}) : ''
  const periodoLabel = mes !== null ? `${MESES_ES[mes-1]} ${ano}` : `Año ${ano}`

  return (
    <div>
      {/* Selector de año */}
      {anos.length > 0 && (
        <div style={{ display:'flex', gap:'6px', marginBottom:'10px', flexWrap:'wrap' }}>
          {anos.map(y => (
            <button key={y} onClick={()=>handleSetAno(y)} style={{
              padding:'5px 16px', borderRadius:'7px', border:'none', fontSize:'13px',
              fontWeight: ano===y ? '700':'400',
              background: ano===y ? 'var(--accent)' : 'var(--inner-bg)',
              color: ano===y ? '#fff' : 'var(--text-muted)', cursor:'pointer',
            }}>{y}</button>
          ))}
        </div>
      )}
      {/* Selector de mes */}
      {mesesDisponibles.length > 0 && (
        <div style={{ display:'flex', gap:'5px', marginBottom:'18px', flexWrap:'wrap' }}>
          {mesesDisponibles.map(m => (
            <button key={m} onClick={()=>handleSetMes(m)} style={{
              padding:'4px 12px', borderRadius:'7px', border:'1px solid var(--border)', fontSize:'12px',
              fontWeight: mes===m ? '700':'400',
              background: mes===m ? 'var(--accent-soft)' : 'transparent',
              color: mes===m ? 'var(--accent)' : 'var(--text-muted)', cursor:'pointer',
            }}>{MESES_ES[m-1]}</button>
          ))}
        </div>
      )}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'16px' }}>
        <div style={{ fontSize:'13px', color:'var(--text-muted)' }}>
          Período: <strong style={{ color:'var(--text-1)' }}>{periodoLabel}</strong> — solo asientos activos
        </div>
        <button onClick={() => {
          const cuerpo = rows.map(r => {
            const movsSorted = [...r.movs].sort((a,b)=>a.fecha.localeCompare(b.fecha))
            const ld = lastDate(r.movs)
            return `<tbody>
              <tr class="sec"><td colspan="6">${escHTML(r.cuenta.codigo)} &nbsp;—&nbsp; ${escHTML(r.cuenta.nombre)}</td></tr>
              <tr class="ini"><td colspan="5">Saldo inicial</td><td class="r">${fmtCont(r.saldoIni)}</td></tr>
              ${movsSorted.map((m,i) => `<tr>
                <td class="c">${fechaCorta(m.fecha)}</td><td class="c">${escHTML(m.doc||'')}</td><td>${escHTML(m.desc||'')}</td>
                <td class="r">${m.deb>0 ? fmtCont(m.deb) : ''}</td><td class="r">${m.cre>0 ? fmtCont(m.cre) : ''}</td>
                <td class="r">${fmtCont(getSaldoRun(r.cuenta, r.saldoIni, movsSorted, i))}</td></tr>`).join('')}
              <tr class="tot"><td colspan="3">${ld ? `Saldo final al ${fechaCorta(ld)}` : 'Saldo final'}</td>
                <td class="r">${fmtCont(r.deb)}</td><td class="r">${fmtCont(r.cre)}</td><td class="r">${fmtCont(getSaldo(r))}</td></tr>
              <tr class="sp"><td colspan="6"></td></tr>
            </tbody>`
          }).join('')
          abrirReporteFormal({
            titulo: 'Libro Mayor',
            periodo: periodoFormal(ano, mes),
            empresa: empresaNombre,
            css: `th:nth-child(1){width:70px} th:nth-child(2){width:80px} th:nth-child(4),th:nth-child(5),th:nth-child(6){width:95px}
              tr.ini td{font-style:italic;color:#444;background:#fafafa}
              tr.ini td.r{font-style:normal}`,
            contenido: `<table>
              <thead><tr><th>Fecha</th><th>Doc.</th><th>Descripción</th><th>Debe</th><th>Haber</th><th>Saldo</th></tr></thead>
              ${cuerpo}
            </table>`,
          })
        }} style={{ padding:'7px 14px', borderRadius:'8px', border:'1.5px solid var(--accent)', background:'transparent', color:'var(--accent)', fontWeight:'600', fontSize:'12px', cursor:'pointer' }}>Descargar PDF</button>
      </div>
      <table style={{ width:'100%', borderCollapse:'collapse' }}>
        <thead>
          <tr style={{ borderBottom:'1px solid var(--border)' }}>
            {['Código','Cuenta','Tipo','Total Debe','Total Haber','Saldo'].map(h=><th key={h} style={th()}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.length===0 && <tr><td colSpan={6} style={{ padding:'36px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px' }}>Sin movimientos en este período</td></tr>}
          {rows.map(r => {
            const saldo = getSaldo(r)
            const movsSorted = [...r.movs].sort((a,b)=>a.fecha.localeCompare(b.fecha))
            const ld = lastDate(r.movs)
            return (
              <Fragment key={r.cuenta.id}>
                <tr style={{ borderBottom:'1px solid var(--border)', cursor:'pointer' }} onClick={()=>setExpanded(expanded===r.cuenta.id ? null : r.cuenta.id)}>
                  <td style={{ padding:'9px 10px', fontSize:'13px', fontWeight:'600', color:'var(--accent)', fontFamily:'monospace' }}>{r.cuenta.codigo}</td>
                  <td style={{ padding:'9px 10px', fontSize:'13px' }}>{r.cuenta.nombre}</td>
                  <td style={{ padding:'9px 10px' }}><span style={{ fontSize:'10px', fontWeight:'600', padding:'2px 7px', borderRadius:'20px', background:'var(--accent-soft)', color:'var(--accent)' }}>{r.cuenta.tipo}</span></td>
                  <td style={{ padding:'9px 10px', fontSize:'13px', textAlign:'right', fontVariantNumeric:'tabular-nums' }}>{Q(r.deb)}</td>
                  <td style={{ padding:'9px 10px', fontSize:'13px', textAlign:'right', fontVariantNumeric:'tabular-nums' }}>{Q(r.cre)}</td>
                  <td style={{ padding:'9px 10px', fontSize:'13px', fontWeight:'700', textAlign:'right', fontVariantNumeric:'tabular-nums', color:saldo>=0?'#16a34a':'#dc2626' }}>
                    {Q(Math.abs(saldo))}
                  </td>
                </tr>
                {expanded===r.cuenta.id && (
                  <tr style={{ background:'var(--inner-bg)', borderBottom:'1px solid var(--border)' }}>
                    <td colSpan={6} style={{ padding:'12px 20px' }}>
                      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:'10px' }}>
                        <span style={{ fontSize:'14px', fontWeight:'700', color:'var(--text-1)' }}>{r.cuenta.codigo} {r.cuenta.nombre}</span>
                        <span style={{ fontSize:'12px', color:'var(--text-muted)', fontStyle:'italic' }}>Saldo inicial: {Q(Math.abs(r.saldoIni))}</span>
                      </div>
                      <table style={{ width:'100%', borderCollapse:'collapse' }}>
                        <thead>
                          <tr style={{ borderBottom:'1px solid var(--border)' }}>
                            {['Fecha','Documento','Descripción','Debe','Haber','Saldo'].map(h=><th key={h} style={{...th(),padding:'4px 8px'}}>{h}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {movsSorted.map((m,i) => {
                            const sRun = getSaldoRun(r.cuenta, r.saldoIni, movsSorted, i)
                            return (
                              <tr key={i} style={{ borderBottom:'1px solid var(--border)', background:m.virtual?'var(--accent-soft)':'transparent' }}>
                                <td style={{ padding:'4px 8px', fontSize:'12px', color:'var(--text-muted)', fontStyle:m.virtual?'italic':'' }}>{m.fecha ? fmtDate(m.fecha) : ''}</td>
                                <td style={{ padding:'4px 8px', fontSize:'12px', color:'var(--text-muted)', fontFamily:'monospace' }}>{m.doc||''}</td>
                                <td style={{ padding:'4px 8px', fontSize:'12px', color:m.virtual?'var(--accent)':'var(--text-1)', fontStyle:m.virtual?'italic':'', fontWeight:m.virtual?'600':'' }}>{m.desc}</td>
                                <td style={{ padding:'4px 8px', fontSize:'12px', textAlign:'right', color:'#16a34a' }}>{m.deb>0 ? Q(m.deb):'–'}</td>
                                <td style={{ padding:'4px 8px', fontSize:'12px', textAlign:'right', color:'#dc2626' }}>{m.cre>0 ? Q(m.cre):'–'}</td>
                                <td style={{ padding:'4px 8px', fontSize:'12px', textAlign:'right', fontWeight:'600', fontVariantNumeric:'tabular-nums', color:sRun>=0?'#16a34a':'#dc2626' }}>
                                  {Q(Math.abs(sRun))}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                      <div style={{ marginTop:'10px', textAlign:'right', fontSize:'12px', fontWeight:'700', color:'var(--text-1)' }}>
                        Saldo final{ld ? ` al ${fmtDate(ld)}` : ''}: <span style={{ color:saldo>=0?'#16a34a':'#dc2626' }}>{Q(Math.abs(saldo))}</span>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── MÓDULO 6: ESTADO DE RESULTADOS ───────────────────────────────────────────

function ResultadosTab({ cuentas, asientos, empresaNombre = '' }) {
  const anos = [...new Set(asientos.map(a => new Date(a.fecha+'T00:00:00').getFullYear()))].sort((a,b)=>b-a)
  const hoy  = new Date().getFullYear()
  const [ano, setAno] = useState(() => anos.includes(hoy) ? hoy : (anos[0] || hoy))
  const [mes, setMes]               = useState(null)
  const [trimestres, setTrimestres] = useState([])
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')
  const usandoRango = !!(fechaDesde && fechaHasta)
  const TRIM_MESES  = { 1:[1,2,3], 2:[4,5,6], 3:[7,8,9], 4:[10,11,12] }
  const TRIM_LABELS = ['1er Trimestre','2do Trimestre','3er Trimestre','4to Trimestre']
  const trimestresOrd = [...trimestres].sort((a,b)=>a-b)
  const mesesEnTrimestres = trimestresOrd.flatMap(t => TRIM_MESES[t])
  const trimLabelStr = trimestresOrd.map(t => TRIM_LABELS[t-1]).join(' + ')
  const handleSetAno  = (y) => { setAno(y); setMes(null); setTrimestres([]); setFechaDesde(''); setFechaHasta('') }
  const handleSetMes  = (m) => { setMes(mes===m ? null : m); setTrimestres([]); setFechaDesde(''); setFechaHasta('') }
  const handleSetTrim = (t) => { setTrimestres(prev => prev.includes(t) ? prev.filter(x=>x!==t) : [...prev,t]); setMes(null); setFechaDesde(''); setFechaHasta('') }
  const limpiarRango = () => { setFechaDesde(''); setFechaHasta('') }
  const mesesDisp = [...new Set(asientos.filter(a => a.estado==='ACTIVO' && new Date(a.fecha+'T00:00:00').getFullYear()===ano).map(a => new Date(a.fecha+'T00:00:00').getMonth()+1))].sort((a,b)=>a-b)
  const periodoLabel = usandoRango ? `${fechaDesde} al ${fechaHasta}` : trimestres.length ? `${trimLabelStr} ${ano}` : mes !== null ? `${MESES_ES[mes-1]} ${ano}` : `Año ${ano}`

  const activos = asientos.filter(a => {
    if (a.estado !== 'ACTIVO') return false
    const d = new Date(a.fecha+'T00:00:00')
    if (usandoRango) return d >= new Date(fechaDesde) && d <= new Date(fechaHasta)
    if (d.getFullYear() !== ano) return false
    const mv = d.getMonth()+1
    if (trimestres.length) return mesesEnTrimestres.includes(mv)
    if (mes !== null) return mv === mes
    return true
  })
  const saldoMap = {}
  activos.forEach(a => {
    (a.conta_lineas||[]).forEach(l => {
      if (!saldoMap[l.cuenta_id]) saldoMap[l.cuenta_id] = { deb:0, cre:0 }
      saldoMap[l.cuenta_id].deb += parseFloat(l.debito)||0
      saldoMap[l.cuenta_id].cre += parseFloat(l.credito)||0
    })
  })
  const getSaldo = (c) => { const s=saldoMap[c.id]||{deb:0,cre:0}; return ['ACTIVO','GASTO'].includes(c.tipo) ? s.deb-s.cre : s.cre-s.deb }

  const ingresos  = cuentas.filter(c=>c.tipo==='INGRESO').sort((a,b)=>a.codigo.localeCompare(b.codigo))
  const gastosOp  = cuentas.filter(c=>c.tipo==='GASTO' && c.subtipo!=='Impuestos').sort((a,b)=>a.codigo.localeCompare(b.codigo))
  const gastosISR = cuentas.filter(c=>c.tipo==='GASTO' && c.subtipo==='Impuestos').sort((a,b)=>a.codigo.localeCompare(b.codigo))
  const totIng       = ingresos.reduce((s,c)=>s+getSaldo(c),0)
  const totGasOp     = gastosOp.reduce((s,c)=>s+getSaldo(c),0)
  const totISR       = gastosISR.reduce((s,c)=>s+getSaldo(c),0)
  const utilAntesISR = totIng - totGasOp
  const utilNeta     = utilAntesISR - totISR

  // Agrupar gastos operativos por subtipo, ordenando grupos por el primer código de cuenta
  const gruposMap = {}
  gastosOp.forEach(c => {
    const g = c.subtipo || 'Otros'
    if (!gruposMap[g]) gruposMap[g] = { cuentas:[], minCodigo: c.codigo }
    gruposMap[g].cuentas.push(c)
    if (c.codigo < gruposMap[g].minCodigo) gruposMap[g].minCodigo = c.codigo
  })
  const gruposGastos = Object.entries(gruposMap)
    .sort((a,b) => a[1].minCodigo.localeCompare(b[1].minCodigo))
    .map(([label, { cuentas }]) => ({ label, cuentas }))

  const [detalle, setDetalle] = useState(null)
  const filaHover = {
    onMouseEnter: e => { e.currentTarget.style.background = 'var(--accent-soft)' },
    onMouseLeave: e => { e.currentTarget.style.background = 'transparent' },
  }
  const subtituloDetalle = usandoRango
    ? `Del ${fechaDesde.split('-').reverse().join('/')} al ${fechaHasta.split('-').reverse().join('/')}`
    : trimestres.length ? `${trimLabelStr} ${ano}`
    : mes !== null ? `${MESES_ES[mes-1]} ${ano}`
    : `Enero – Diciembre ${ano}`

  const Fila = ({ c }) => { const saldo=getSaldo(c); if (!saldo) return null; return (
    <tr onClick={() => setDetalle({ cuenta:c })} title="Ver de dónde sale este monto" {...filaHover}
      style={{ borderBottom:'1px solid var(--border)', cursor:'pointer' }}>
      <td style={{ padding:'6px 12px', fontSize:'12px', color:'var(--text-muted)', fontFamily:'monospace' }}>{c.codigo}</td>
      <td style={{ padding:'6px 12px', fontSize:'13px' }}>{c.nombre}</td>
      <td style={{ padding:'6px 12px', fontSize:'13px', textAlign:'right', fontVariantNumeric:'tabular-nums' }}>{Q(saldo)}</td>
    </tr>
  )}

  const descargarPDF = () => {
    const fmt = v => { const n = Number(v||0); const s = Math.abs(n).toLocaleString('es-GT', { minimumFractionDigits:2, maximumFractionDigits:2 }); return n < 0 ? `(${s})` : s }
    const esc = t => String(t ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    const mesMin = m => MESES_ES[m-1].toLowerCase()
    const ultimo = m => new Date(ano, m, 0).getDate()
    const fechaLarga = s => { const [y,m,d] = s.split('-').map(Number); return `${d} de ${mesMin(m)} de ${y}` }
    const consecutivos = trimestresOrd.every((t,i) => i===0 || t === trimestresOrd[i-1]+1)
    const periodo = usandoRango
      ? `Del ${fechaLarga(fechaDesde)} al ${fechaLarga(fechaHasta)}`
      : trimestres.length && consecutivos
        ? (() => { const ini = TRIM_MESES[trimestresOrd[0]][0], fin = TRIM_MESES[trimestresOrd[trimestresOrd.length-1]][2]
            return `Del 1 de ${mesMin(ini)} al ${ultimo(fin)} de ${mesMin(fin)} de ${ano}` })()
        : trimestres.length ? `${trimLabelStr} ${ano}`
        : mes !== null ? `Del 1 al ${ultimo(mes)} de ${mesMin(mes)} de ${ano}`
        : `Del 1 de enero al 31 de diciembre de ${ano}`
    const fila = c => `<tr><td class="cod">${esc(c.codigo)}</td><td class="cta">${esc(c.nombre)}</td><td class="r">${fmt(getSaldo(c))}</td></tr>`
    const filas = lista => lista.filter(c => getSaldo(c) !== 0).map(fila).join('')
    const sp = `<tr class="sp"><td colspan="3"></td></tr>`

    const gastosHTML = gruposGastos.map(({ label, cuentas: gc }) => {
      const f = gc.filter(c => getSaldo(c) !== 0)
      if (!f.length) return ''
      const sub = gc.reduce((s,c) => s+getSaldo(c), 0)
      return `<tr class="grp"><td colspan="3">${esc(label)}</td></tr>${f.map(fila).join('')}
        <tr class="sub"><td></td><td>Subtotal ${esc(label)}</td><td class="r">${fmt(sub)}</td></tr>`
    }).join('')
    const hayISR = gastosISR.some(c => getSaldo(c) !== 0)

    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Estado de Resultados — ${esc(periodoLabel)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:9pt;color:#000;padding:14mm 18mm}
  .toolbar{position:fixed;top:10px;right:10px;display:flex;gap:8px;z-index:999}
  .toolbar button{padding:7px 14px;border:none;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer}
  .btn-print{background:#1a56db;color:#fff}
  .btn-close{background:#e5e7eb;color:#333}
  .enc{text-align:center;margin-bottom:14px;line-height:1.45}
  .enc .emp{font-size:11pt;font-weight:bold;text-transform:uppercase}
  .enc h1{font-size:11pt;font-weight:bold;text-transform:uppercase;margin-top:2px}
  .enc .per{font-size:9pt}
  .enc .exp{font-size:8pt;color:#444}
  table{border-collapse:collapse;width:100%}
  th{background:#e8e8e8;font-weight:bold;font-size:8.5pt;padding:4px 6px;border:1px solid #666;text-align:center}
  th:last-child{width:140px}
  td{font-size:8.5pt;padding:3px 6px;border:1px solid #ccc}
  td.r{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  td.cod{width:70px;text-align:center}
  tr.sec td{background:#e8e8e8;font-weight:bold;border:1px solid #666;text-transform:uppercase}
  tr.grp td{font-weight:bold;font-style:italic;background:#fafafa}
  tr.sub td{font-weight:bold;color:#333}
  tr.tot td{font-weight:bold;background:#f0f0f0;border:1px solid #666}
  tr.sp td{border:none;height:8px;padding:0}
  tr.final td{font-weight:bold;background:#e8e8e8;border:1px solid #666;border-top:2px solid #000;border-bottom:3px double #000;padding:5px 6px}
  .firmas{display:flex;justify-content:space-around;margin-top:70px}
  .firmas div{width:38%;border-top:1px solid #000;text-align:center;padding-top:4px;font-size:8.5pt}
  .gen{margin-top:18px;font-size:7pt;color:#666;text-align:right}
  @media print{.toolbar{display:none}@page{size:letter portrait;margin:12mm}body{padding:0}}
</style></head><body>
<div class="toolbar">
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
  <button class="btn-close" onclick="window.close()">✕ Cerrar</button>
</div>
<div class="enc">
  ${empresaNombre ? `<div class="emp">${esc(empresaNombre)}</div>` : ''}
  <h1>Estado de Resultados</h1>
  <div class="per">${periodo}</div>
  <div class="exp">(Cifras expresadas en Quetzales)</div>
</div>
<table>
  <thead><tr><th>Código</th><th>Cuenta</th><th>Monto</th></tr></thead>
  <tbody>
    <tr class="sec"><td colspan="3">Ingresos</td></tr>
    ${filas(ingresos)}
    <tr class="tot"><td></td><td>TOTAL INGRESOS</td><td class="r">${fmt(totIng)}</td></tr>
    ${sp}
    <tr class="sec"><td colspan="3">Costos y Gastos Operativos</td></tr>
    ${gastosHTML}
    <tr class="tot"><td></td><td>TOTAL COSTOS Y GASTOS OPERATIVOS</td><td class="r">${fmt(totGasOp)}</td></tr>
    ${sp}
    <tr class="tot"><td></td><td>UTILIDAD ANTES DE ISR</td><td class="r">${fmt(utilAntesISR)}</td></tr>
    ${sp}
    ${hayISR ? `<tr class="sec"><td colspan="3">Impuesto Sobre la Renta</td></tr>
    ${filas(gastosISR)}
    <tr class="tot"><td></td><td>ISR DEL PERÍODO</td><td class="r">${fmt(totISR)}</td></tr>
    ${sp}` : ''}
    <tr class="final"><td></td><td>${utilNeta >= 0 ? 'UTILIDAD NETA DEL PERÍODO' : 'PÉRDIDA NETA DEL PERÍODO'}</td><td class="r">${fmt(utilNeta)}</td></tr>
  </tbody>
</table>
<div class="firmas"><div>Contador</div><div>Propietario / Representante Legal</div></div>
<div class="gen">Generado: ${new Date().toLocaleDateString('es-GT', { day:'2-digit', month:'2-digit', year:'numeric' })}</div>
</body></html>`)
    w.document.close()
  }

  return (
    <div style={{ maxWidth:'580px' }}>
      {/* Selector de año */}
      {anos.length > 0 && (
        <div style={{ display:'flex', gap:'6px', marginBottom:'8px', flexWrap:'wrap' }}>
          {anos.map(y => (
            <button key={y} onClick={() => handleSetAno(y)} style={{
              padding:'5px 16px', borderRadius:'7px', border:'none', fontSize:'13px',
              fontWeight: ano===y ? '700':'400',
              background: ano===y ? 'var(--accent)' : 'var(--inner-bg)',
              color: ano===y ? '#fff' : 'var(--text-muted)', cursor:'pointer',
            }}>{y}</button>
          ))}
        </div>
      )}
      <div style={{ display:'flex', gap:'5px', marginBottom:'8px', flexWrap:'wrap' }}>
        {[1,2,3,4].map(t => (
          <button key={t} onClick={()=>handleSetTrim(t)} style={{
            padding:'4px 14px', borderRadius:'7px', border:'1px solid var(--border)', fontSize:'12px',
            fontWeight: trimestres.includes(t) ? '700':'400',
            background: trimestres.includes(t) ? 'var(--accent)' : 'transparent',
            color: trimestres.includes(t) ? '#fff' : 'var(--text-muted)', cursor:'pointer',
          }}>{TRIM_LABELS[t-1]}</button>
        ))}
      </div>
      {mesesDisp.length > 0 && (
        <div style={{ display:'flex', gap:'5px', marginBottom:'14px', flexWrap:'wrap' }}>
          {mesesDisp.map(m => {
            const enTrim = mesesEnTrimestres.includes(m)
            return (
              <button key={m} onClick={()=>handleSetMes(m)} style={{
                padding:'4px 12px', borderRadius:'7px', border:'1px solid var(--border)', fontSize:'12px',
                fontWeight: mes===m ? '700':'400',
                background: mes===m ? 'var(--accent-soft)' : enTrim ? 'rgba(88,86,214,0.10)' : 'transparent',
                color: mes===m ? 'var(--accent)' : enTrim ? 'var(--accent)' : 'var(--text-muted)', cursor:'pointer',
              }}>{MESES_ES[m-1]}</button>
            )
          })}
        </div>
      )}
      {/* Rango de fechas */}
      <div style={{
        display:'flex', alignItems:'center', gap:'10px', flexWrap:'wrap',
        marginBottom:'14px', padding:'10px 16px', borderRadius:'10px',
        border: usandoRango ? '1px solid var(--accent)' : '1px solid var(--border)',
        background:'var(--inner-bg)', transition:'border-color 0.2s',
      }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: usandoRango ? 'var(--accent)' : 'var(--text-muted)', flexShrink:0 }}>
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
        </svg>
        <span style={{ fontSize:'11px', fontWeight:'700', color: usandoRango ? 'var(--accent)' : 'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em' }}>Rango</span>
        <div style={{ width:'1px', height:'16px', background:'var(--border)', flexShrink:0 }}/>
        <span style={{ fontSize:'12px', color:'var(--text-muted)' }}>Desde</span>
        <input type="date" value={fechaDesde}
          onChange={e => { setFechaDesde(e.target.value); setMes(null); setTrimestres([]) }}
          style={{
            padding:'5px 10px', borderRadius:'8px', border:'1px solid var(--border)',
            background:'var(--card-bg)', color:'var(--text-1)', fontSize:'12px',
            colorScheme:'dark', outline:'none', cursor:'pointer',
          }}
        />
        <span style={{ fontSize:'13px', color:'var(--text-muted)', fontWeight:'300' }}>—</span>
        <span style={{ fontSize:'12px', color:'var(--text-muted)' }}>Hasta</span>
        <input type="date" value={fechaHasta}
          onChange={e => { setFechaHasta(e.target.value); setMes(null); setTrimestres([]) }}
          style={{
            padding:'5px 10px', borderRadius:'8px', border:'1px solid var(--border)',
            background:'var(--card-bg)', color:'var(--text-1)', fontSize:'12px',
            colorScheme:'dark', outline:'none', cursor:'pointer',
          }}
        />
        {usandoRango && (
          <button onClick={limpiarRango} style={{
            marginLeft:'4px', padding:'4px 10px', borderRadius:'6px',
            border:'1px solid var(--border)', background:'transparent',
            color:'var(--text-muted)', fontSize:'11px', cursor:'pointer',
            display:'flex', alignItems:'center', gap:'4px',
          }}>✕ Limpiar</button>
        )}
      </div>
      <div style={{ display:'flex', justifyContent:'flex-end', marginBottom:'16px' }}>
        <button onClick={descargarPDF} style={{ padding:'7px 14px', borderRadius:'8px', border:'1.5px solid var(--accent)', background:'transparent', color:'var(--accent)', fontWeight:'600', fontSize:'12px', cursor:'pointer' }}>Descargar PDF</button>
      </div>
      <div style={{ textAlign:'center', marginBottom:'24px' }}>
        <div style={{ fontSize:'15px', fontWeight:'700', color:'var(--text-1)', textTransform:'uppercase', letterSpacing:'0.04em' }}>Estado de Resultados</div>
        <div style={{ fontSize:'12px', color:'var(--text-muted)' }}>
          {trimestres.length === 1
            ? `${TRIM_LABELS[trimestres[0]-1]} ${ano} · ${MESES_ES[TRIM_MESES[trimestres[0]][0]-1]} – ${MESES_ES[TRIM_MESES[trimestres[0]][2]-1]}`
            : trimestres.length > 1 ? `${trimLabelStr} ${ano}`
            : mes !== null ? `${MESES_ES[mes-1]} ${ano}`
            : `Enero – Diciembre ${ano}`}
        </div>
      </div>

      {/* INGRESOS — lista plana */}
      <div style={{ marginBottom:'20px' }}>
        <div style={{ fontSize:'11px', fontWeight:'700', color:'#16a34a', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:'8px', padding:'0 12px' }}>Ingresos</div>
        <table style={{ width:'100%', borderCollapse:'collapse' }}>
          <tbody>{ingresos.map(c=><Fila key={c.id} c={c} />)}</tbody>
          <tfoot>
            <tr style={{ borderTop:'2px solid var(--border)', background:'var(--inner-bg)' }}>
              <td colSpan={2} style={{ padding:'8px 12px', fontSize:'13px', fontWeight:'700' }}>Total Ingresos</td>
              <td style={{ padding:'8px 12px', fontSize:'14px', fontWeight:'700', textAlign:'right', color:'#16a34a' }}>{Q(totIng)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* COSTOS Y GASTOS OPERATIVOS — agrupados por subtipo */}
      <div style={{ marginBottom:'20px' }}>
        <div style={{ fontSize:'11px', fontWeight:'700', color:'#ea580c', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:'8px', padding:'0 12px' }}>Costos y Gastos Operativos</div>
        {gruposGastos.map(({ label, cuentas: gc }) => {
          const subTotal = gc.reduce((s,c)=>s+getSaldo(c),0)
          const filas = gc.filter(c=>getSaldo(c)!==0)
          if (!filas.length) return null
          return (
            <div key={label} style={{ marginBottom:'12px' }}>
              <div style={{ fontSize:'11px', fontWeight:'600', color:'var(--text-muted)', padding:'5px 12px', background:'var(--inner-bg)', borderRadius:'6px', marginBottom:'2px' }}>{label}</div>
              <table style={{ width:'100%', borderCollapse:'collapse' }}>
                <tbody>{gc.map(c=><Fila key={c.id} c={c} />)}</tbody>
                <tfoot>
                  <tr style={{ borderTop:'1px solid var(--border)' }}>
                    <td colSpan={2} style={{ padding:'6px 12px', fontSize:'12px', color:'var(--text-muted)' }}>Subtotal {label}</td>
                    <td style={{ padding:'6px 12px', fontSize:'12px', fontWeight:'600', textAlign:'right', color:'var(--text-muted)', fontVariantNumeric:'tabular-nums' }}>{Q(subTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )
        })}
        <table style={{ width:'100%', borderCollapse:'collapse' }}>
          <tfoot>
            <tr style={{ borderTop:'2px solid var(--border)', background:'var(--inner-bg)' }}>
              <td colSpan={2} style={{ padding:'8px 12px', fontSize:'13px', fontWeight:'700' }}>Total Costos y Gastos Operativos</td>
              <td style={{ padding:'8px 12px', fontSize:'14px', fontWeight:'700', textAlign:'right', color:'#ea580c' }}>{Q(totGasOp)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* UTILIDAD ANTES DE ISR */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'10px 12px', background:'var(--inner-bg)', borderRadius:'8px', marginBottom:'20px' }}>
        <span style={{ fontSize:'13px', fontWeight:'700', color:'var(--text-1)' }}>UTILIDAD ANTES DE ISR</span>
        <span style={{ fontSize:'14px', fontWeight:'700', color: utilAntesISR>=0 ? '#16a34a':'#dc2626', fontVariantNumeric:'tabular-nums' }}>{Q(utilAntesISR)}</span>
      </div>

      {/* IMPUESTO SOBRE LA RENTA */}
      {gastosISR.some(c=>getSaldo(c)!==0) && (
        <div style={{ marginBottom:'20px' }}>
          <div style={{ fontSize:'11px', fontWeight:'700', color:'#7c3aed', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:'8px', padding:'0 12px' }}>Impuesto Sobre la Renta</div>
          <table style={{ width:'100%', borderCollapse:'collapse' }}>
            <tbody>{gastosISR.map(c=><Fila key={c.id} c={c} />)}</tbody>
            <tfoot>
              <tr style={{ borderTop:'2px solid var(--border)', background:'var(--inner-bg)' }}>
                <td colSpan={2} style={{ padding:'8px 12px', fontSize:'13px', fontWeight:'700' }}>ISR del Período</td>
                <td style={{ padding:'8px 12px', fontSize:'14px', fontWeight:'700', textAlign:'right', color:'#7c3aed', fontVariantNumeric:'tabular-nums' }}>{Q(totISR)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* UTILIDAD NETA DEL PERÍODO */}
      <div onClick={() => setDetalle({ utilidad:true, titulo: utilNeta>=0 ? 'Utilidad neta del período' : 'Pérdida neta del período' })}
        title="Ver cómo se forma el resultado"
        style={{ padding:'18px', borderRadius:'12px', cursor:'pointer', background: utilNeta>=0 ? '#dcfce720':'#fee2e220', border:`1.5px solid ${utilNeta>=0 ? '#16a34a40':'#dc262640'}` }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <span style={{ fontSize:'15px', fontWeight:'700' }}>{utilNeta>=0 ? 'UTILIDAD NETA DEL PERÍODO':'PÉRDIDA NETA DEL PERÍODO'}</span>
          <span style={{ fontSize:'20px', fontWeight:'700', color: utilNeta>=0 ? '#16a34a':'#dc2626' }}>{Q(Math.abs(utilNeta))}</span>
        </div>
      </div>
      {detalle && (
        <DetalleCuentaModal detalle={detalle} asientos={activos} cuentas={cuentas}
          subtitulo={subtituloDetalle} onClose={() => setDetalle(null)} />
      )}
    </div>
  )
}

// ── MÓDULO 7: BALANCE GENERAL ─────────────────────────────────────────────────

// Detalle de una cuenta del Balance: movimientos del Libro Diario agrupados por mes.
// detalle = { cuenta } para una cuenta, o { utilidad:true } para Utilidad/Pérdida del ejercicio.
function DetalleCuentaModal({ detalle, asientos, cuentas, subtitulo, onClose }) {
  const [mesAbierto, setMesAbierto] = useState(null)
  const [asientoAbierto, setAsientoAbierto] = useState(null)
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const cuentaMap = Object.fromEntries(cuentas.map(c => [c.id, c]))
  const esUtil = !!detalle.utilidad
  const idsRes = new Set(cuentas.filter(c => c.tipo==='INGRESO' || c.tipo==='GASTO').map(c => c.id))
  // Efecto en el saldo: cuenta deudora (Activo/Gasto) = Debe − Haber; acreedora = Haber − Debe.
  // Para la utilidad: ingresos (H−D) − gastos (D−H) = H − D en ambos casos.
  const signo = esUtil ? -1 : (['ACTIVO','GASTO'].includes(detalle.cuenta.tipo) ? 1 : -1)
  const pertenece = (l) => esUtil ? idsRes.has(l.cuenta_id) : l.cuenta_id === detalle.cuenta.id

  const movs = []
  ;[...asientos].sort((a,b) => a.fecha.localeCompare(b.fecha)).forEach(a => {
    (a.conta_lineas||[]).forEach((l, i) => {
      if (!pertenece(l)) return
      const deb = parseFloat(l.debito)||0, cre = parseFloat(l.credito)||0
      movs.push({ key:`${a.id}-${i}`, a, l, deb, cre, efecto: signo*(deb-cre), ym: a.fecha.slice(0,7) })
    })
  })

  let acum = 0
  const grupos = []
  movs.forEach(m => {
    let g = grupos[grupos.length-1]
    if (!g || g.ym !== m.ym) { g = { ym:m.ym, deb:0, cre:0, efecto:0, movs:[] }; grupos.push(g) }
    acum += m.efecto
    g.deb += m.deb; g.cre += m.cre; g.efecto += m.efecto; g.movs.push({ ...m, saldo:acum })
    g.saldo = acum
  })
  const variosAnos = new Set(grupos.map(g => g.ym.slice(0,4))).size > 1
  const mesLabel = (ym) => MESES_ES[parseInt(ym.slice(5,7))-1] + (variosAnos ? ` ${ym.slice(0,4)}` : '')
  const totDeb = grupos.reduce((s,g)=>s+g.deb,0)
  const totCre = grupos.reduce((s,g)=>s+g.cre,0)

  // Para la utilidad, el detalle del mes se resume por cuenta en vez de movimiento por movimiento
  const resumenPorCuenta = (g) => {
    const m = {}
    g.movs.forEach(x => { m[x.l.cuenta_id] = (m[x.l.cuenta_id]||0) + x.efecto })
    return Object.entries(m).map(([id, v]) => ({ c: cuentaMap[id], v }))
      .filter(x => x.c && Math.abs(x.v) >= 0.005)
      .sort((a,b) => a.c.codigo.localeCompare(b.c.codigo))
  }

  const titulo = detalle.titulo ? detalle.titulo : esUtil ? 'Utilidad / Pérdida del ejercicio' : `${detalle.cuenta.codigo} · ${detalle.cuenta.nombre}`
  const num = { textAlign:'right', fontVariantNumeric:'tabular-nums', fontFamily:'var(--font-mono)', whiteSpace:'nowrap' }
  const th = { padding:'8px 10px', fontSize:'11px', fontWeight:'700', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', borderBottom:'1px solid var(--border)' }
  const colorSaldo = (v) => v < 0 ? 'var(--red)' : 'var(--text-1)'
  const chevron = (open) => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ transform: open?'rotate(90deg)':'none', transition:'transform .15s', flexShrink:0 }}><polyline points="9 18 15 12 9 6"/></svg>
  )

  return (
    <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.65)', zIndex:400, display:'flex', alignItems:'center', justifyContent:'center', padding:'20px' }}>
      <div onClick={e=>e.stopPropagation()} style={{ background:'var(--card-bg)', borderRadius:'16px', width:'860px', maxWidth:'calc(100vw - 24px)', maxHeight:'88vh', display:'flex', flexDirection:'column', border:'1px solid var(--border)', boxShadow:'0 20px 60px rgba(0,0,0,0.5)' }}>
        <div style={{ padding:'18px 22px', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:'12px' }}>
          <div>
            <div style={{ fontSize:'16px', fontWeight:'700', color:'var(--text-1)' }}>{titulo}</div>
            <div style={{ fontSize:'12px', color:'var(--text-muted)', marginTop:'3px' }}>
              {subtitulo} · {movs.length} movimiento{movs.length===1?'':'s'} del Libro Diario
            </div>
          </div>
          <button onClick={onClose} title="Cerrar (Esc)" style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:'20px', lineHeight:1, padding:'2px 6px' }}>✕</button>
        </div>

        <div style={{ overflow:'auto', padding:'8px 14px 14px' }}>
          {grupos.length === 0 ? (
            <div style={{ padding:'30px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px' }}>Sin movimientos en el período.</div>
          ) : (
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'13px' }}>
              <thead>
                <tr>
                  <th style={{ ...th, textAlign:'left' }}>Mes</th>
                  <th style={{ ...th, textAlign:'right' }}>Debe</th>
                  <th style={{ ...th, textAlign:'right' }}>Haber</th>
                  <th style={{ ...th, textAlign:'right' }}>{esUtil ? 'Resultado' : 'Movimiento'}</th>
                  <th style={{ ...th, textAlign:'right' }}>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map(g => {
                  const open = mesAbierto === g.ym
                  return (
                    <Fragment key={g.ym}>
                      <tr onClick={() => { setMesAbierto(open ? null : g.ym); setAsientoAbierto(null) }}
                        style={{ cursor:'pointer', borderBottom:'1px solid var(--border)', background: open ? 'var(--accent-soft)' : 'transparent' }}>
                        <td style={{ padding:'9px 10px', fontWeight:'600', color: open ? 'var(--accent-bright)' : 'var(--text-1)' }}>
                          <span style={{ display:'inline-flex', alignItems:'center', gap:'8px' }}>{chevron(open)}{mesLabel(g.ym)}
                            <span style={{ fontSize:'11px', fontWeight:'400', color:'var(--text-muted)' }}>({g.movs.length})</span></span>
                        </td>
                        <td style={{ padding:'9px 10px', ...num }}>{g.deb ? Qp(g.deb) : '–'}</td>
                        <td style={{ padding:'9px 10px', ...num }}>{g.cre ? Qp(g.cre) : '–'}</td>
                        <td style={{ padding:'9px 10px', ...num, color: g.efecto<0 ? 'var(--red)' : 'var(--green)' }}>{g.efecto>0?'+':''}{Qp(g.efecto)}</td>
                        <td style={{ padding:'9px 10px', ...num, fontWeight:'700', color: colorSaldo(g.saldo) }}>{Qp(g.saldo)}</td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={5} style={{ padding:'4px 0 12px 22px', background:'var(--inner-bg)' }}>
                            {esUtil ? (
                              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'12px' }}>
                                <tbody>
                                  {resumenPorCuenta(g).map(({ c, v }) => (
                                    <tr key={c.id} style={{ borderBottom:'1px solid var(--border)' }}>
                                      <td style={{ padding:'6px 10px', width:'60px', color:'var(--text-muted)', fontFamily:'var(--font-mono)' }}>{c.codigo}</td>
                                      <td style={{ padding:'6px 10px' }}>{c.nombre} <span style={{ fontSize:'10px', color:'var(--text-muted)' }}>{c.tipo==='INGRESO'?'Ingreso':'Gasto'}</span></td>
                                      <td style={{ padding:'6px 10px', ...num, color: v<0 ? 'var(--red)' : 'var(--green)' }}>{v>0?'+':''}{Qp(v)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            ) : (
                              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'12px' }}>
                                <thead>
                                  <tr>
                                    {['Fecha','Doc','Descripción','Debe','Haber','Saldo'].map((h,i) => (
                                      <th key={h} style={{ ...th, fontSize:'10px', padding:'6px 10px', textAlign: i>=3 ? 'right':'left' }}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {g.movs.map(m => {
                                    const aOpen = asientoAbierto === m.key
                                    const docRef = m.a.no_factura || (m.a.tipo==='VENTA' ? 'PV' : m.a.tipo==='COMPRA' ? 'PC' : 'PG')
                                    return (
                                      <Fragment key={m.key}>
                                        <tr onClick={() => setAsientoAbierto(aOpen ? null : m.key)} title="Ver partida completa"
                                          style={{ cursor:'pointer', borderBottom:'1px solid var(--border)', background: aOpen ? 'var(--card-bg)' : 'transparent' }}>
                                          <td style={{ padding:'6px 10px', whiteSpace:'nowrap', fontFamily:'var(--font-mono)' }}>{m.a.fecha.split('-').reverse().join('/')}</td>
                                          <td style={{ padding:'6px 10px', color:'var(--text-muted)', whiteSpace:'nowrap' }}>{docRef}</td>
                                          <td style={{ padding:'6px 10px' }}>{m.a.descripcion || '–'}</td>
                                          <td style={{ padding:'6px 10px', ...num }}>{m.deb ? Qp(m.deb) : ''}</td>
                                          <td style={{ padding:'6px 10px', ...num }}>{m.cre ? Qp(m.cre) : ''}</td>
                                          <td style={{ padding:'6px 10px', ...num, color: colorSaldo(m.saldo) }}>{Qp(m.saldo)}</td>
                                        </tr>
                                        {aOpen && (
                                          <tr>
                                            <td colSpan={6} style={{ padding:'6px 10px 10px 28px', background:'var(--card-bg)', borderBottom:'1px solid var(--border)' }}>
                                              <div style={{ fontSize:'10px', fontWeight:'700', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'4px' }}>Partida completa</div>
                                              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'12px' }}>
                                                <tbody>
                                                  {(m.a.conta_lineas||[]).map((l, i) => {
                                                    const c = cuentaMap[l.cuenta_id]
                                                    const esEsta = l.cuenta_id === detalle.cuenta.id
                                                    const d = parseFloat(l.debito)||0, h = parseFloat(l.credito)||0
                                                    return (
                                                      <tr key={i} style={{ color: esEsta ? 'var(--accent-bright)' : 'var(--text-1)', fontWeight: esEsta ? '600':'400' }}>
                                                        <td style={{ padding:'3px 8px', width:'60px', fontFamily:'var(--font-mono)', color: esEsta ? undefined : 'var(--text-muted)' }}>{c?.codigo || '?'}</td>
                                                        <td style={{ padding:'3px 8px', paddingLeft: h && !d ? '28px' : '8px' }}>{c?.nombre || 'Cuenta eliminada'}</td>
                                                        <td style={{ padding:'3px 8px', ...num, width:'110px' }}>{d ? Qp(d) : ''}</td>
                                                        <td style={{ padding:'3px 8px', ...num, width:'110px' }}>{h ? Qp(h) : ''}</td>
                                                      </tr>
                                                    )
                                                  })}
                                                </tbody>
                                              </table>
                                            </td>
                                          </tr>
                                        )}
                                      </Fragment>
                                    )
                                  })}
                                </tbody>
                              </table>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
              <tfoot>
                <tr style={{ borderTop:'2px solid var(--border)', background:'var(--inner-bg)' }}>
                  <td style={{ padding:'10px', fontWeight:'700' }}>Total</td>
                  <td style={{ padding:'10px', ...num, fontWeight:'700' }}>{Qp(totDeb)}</td>
                  <td style={{ padding:'10px', ...num, fontWeight:'700' }}>{Qp(totCre)}</td>
                  <td></td>
                  <td style={{ padding:'10px', ...num, fontWeight:'700', fontSize:'14px', color: acum<0 ? 'var(--red)' : 'var(--accent-bright)' }}>{Qp(acum)}</td>
                </tr>
              </tfoot>
            </table>
          )}
          <div style={{ fontSize:'11px', color:'var(--text-muted)', marginTop:'10px', padding:'0 4px' }}>
            Clic en un mes para ver {esUtil ? 'el resultado por cuenta' : 'sus movimientos; clic en un movimiento para ver la partida completa'}. El total final coincide con el reporte.
          </div>
        </div>
      </div>
    </div>
  )
}

function BalanceTab({ cuentas, asientos, empresaNombre = '' }) {
  const anos = [...new Set(asientos.map(a => new Date(a.fecha+'T00:00:00').getFullYear()))].sort((a,b)=>b-a)
  const hoy  = new Date().getFullYear()
  const [ano, setAno] = useState(() => anos.includes(hoy) ? hoy : (anos[0] || hoy))
  const [meses, setMeses] = useState([])
  const handleSetAno = (y) => { setAno(y); setMeses([]) }
  const handleSetMes = (m) => setMeses(prev => prev.includes(m) ? prev.filter(x=>x!==m) : [...prev,m])
  const mesCutoff = meses.length ? Math.max(...meses) : null
  const mesesDisp = [...new Set(asientos.filter(a => a.estado==='ACTIVO' && new Date(a.fecha+'T00:00:00').getFullYear()===ano).map(a => new Date(a.fecha+'T00:00:00').getMonth()+1))].sort((a,b)=>a-b)
  const periodoLabel = mesCutoff !== null ? `${MESES_ES[mesCutoff-1]} ${ano}` : `Año ${ano}`

  const activosAno = asientos.filter(a => {
    if (a.estado !== 'ACTIVO') return false
    const d = new Date(a.fecha+'T00:00:00')
    if (d.getFullYear() !== ano) return false
    if (mesCutoff !== null && d.getMonth()+1 > mesCutoff) return false
    return true
  })
  const saldoMap = {}
  activosAno.forEach(a => {
    (a.conta_lineas||[]).forEach(l => {
      if (!saldoMap[l.cuenta_id]) saldoMap[l.cuenta_id] = { deb:0, cre:0 }
      saldoMap[l.cuenta_id].deb += parseFloat(l.debito)||0
      saldoMap[l.cuenta_id].cre += parseFloat(l.credito)||0
    })
  })
  const getSaldo = (c) => { const s=saldoMap[c.id]||{deb:0,cre:0}; return ['ACTIVO','GASTO'].includes(c.tipo) ? s.deb-s.cre : s.cre-s.deb }

  const cActivos  = cuentas.filter(c=>c.tipo==='ACTIVO').sort((a,b)=>a.codigo.localeCompare(b.codigo))
  const cPasivos  = cuentas.filter(c=>c.tipo==='PASIVO').sort((a,b)=>a.codigo.localeCompare(b.codigo))
  const cCapital  = cuentas.filter(c=>c.tipo==='CAPITAL').sort((a,b)=>a.codigo.localeCompare(b.codigo))
  const cIngresos = cuentas.filter(c=>c.tipo==='INGRESO')
  const cGastos   = cuentas.filter(c=>c.tipo==='GASTO')

  const totAct = cActivos.reduce((s,c)=>s+getSaldo(c),0)
  const totPas = cPasivos.reduce((s,c)=>s+getSaldo(c),0)
  const totCap = cCapital.reduce((s,c)=>s+getSaldo(c),0)
  const utilidad = cIngresos.reduce((s,c)=>s+getSaldo(c),0) - cGastos.reduce((s,c)=>s+getSaldo(c),0)
  const totPasCap = totPas + totCap + utilidad
  const cuadra = Math.abs(totAct - totPasCap) < 0.01

  const [detalle, setDetalle] = useState(null)
  const filaHover = {
    onMouseEnter: e => { e.currentTarget.style.background = 'var(--accent-soft)' },
    onMouseLeave: e => { e.currentTarget.style.background = 'transparent' },
  }

  const Fila = ({ c }) => { const s=getSaldo(c); if (!s) return null; return (
    <tr onClick={() => setDetalle({ cuenta:c })} title="Ver de dónde sale este saldo" {...filaHover}
      style={{ borderBottom:'1px solid var(--border)', cursor:'pointer' }}>
      <td style={{ padding:'7px 12px', fontSize:'12px', color:'var(--text-muted)', fontFamily:'monospace' }}>{c.codigo}</td>
      <td style={{ padding:'7px 12px', fontSize:'13px' }}>{c.nombre}</td>
      <td style={{ padding:'7px 12px', fontSize:'13px', textAlign:'right', fontVariantNumeric:'tabular-nums' }}>{Q(s)}</td>
    </tr>
  )}

  const Seccion = ({ titulo, rows, tot, color, borderColor, extra }) => (
    <div style={{ marginBottom:'20px' }}>
      <div style={{ fontSize:'11px', fontWeight:'700', color, textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:'8px', padding:'0 12px' }}>{titulo}</div>
      <table style={{ width:'100%', borderCollapse:'collapse' }}>
        <tbody>
          {rows.map(c=><Fila key={c.id} c={c} />)}
          {extra}
        </tbody>
        <tfoot>
          <tr style={{ borderTop:`2px solid ${borderColor}`, background:'var(--inner-bg)' }}>
            <td colSpan={2} style={{ padding:'8px 12px', fontSize:'13px', fontWeight:'700' }}>Total {titulo}</td>
            <td style={{ padding:'8px 12px', fontSize:'14px', fontWeight:'700', textAlign:'right', color }}>{Q(tot)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )

  const handlePDFBalance = () => {
    const fmt = v => { const n = Number(v||0); const s = Math.abs(n).toLocaleString('es-GT', { minimumFractionDigits:2, maximumFractionDigits:2 }); return n < 0 ? `(${s})` : s }
    const esc = t => String(t ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    const corte = mesCutoff !== null
      ? `Al ${new Date(ano, mesCutoff, 0).getDate()} de ${MESES_ES[mesCutoff-1].toLowerCase()} de ${ano}`
      : `Al 31 de diciembre de ${ano}`
    const filas = (lista) => lista.filter(c => getSaldo(c) !== 0).map(c =>
      `<tr><td class="cod">${esc(c.codigo)}</td><td class="cta">${esc(c.nombre)}</td><td class="r">${fmt(getSaldo(c))}</td></tr>`).join('')
    const seccion = (titulo, cuerpo, total) => `
      <tr class="sec"><td colspan="3">${titulo}</td></tr>
      ${cuerpo}
      <tr class="tot"><td></td><td>TOTAL ${titulo}</td><td class="r">${fmt(total)}</td></tr>
      <tr class="sp"><td colspan="3"></td></tr>`

    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Balance General — ${esc(periodoLabel)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Arial,sans-serif;font-size:9pt;color:#000;padding:14mm 18mm}
  .toolbar{position:fixed;top:10px;right:10px;display:flex;gap:8px;z-index:999}
  .toolbar button{padding:7px 14px;border:none;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer}
  .btn-print{background:#1a56db;color:#fff}
  .btn-close{background:#e5e7eb;color:#333}
  .enc{text-align:center;margin-bottom:14px;line-height:1.45}
  .enc .emp{font-size:11pt;font-weight:bold;text-transform:uppercase}
  .enc h1{font-size:11pt;font-weight:bold;text-transform:uppercase;margin-top:2px}
  .enc .per{font-size:9pt}
  .enc .exp{font-size:8pt;color:#444}
  table{border-collapse:collapse;width:100%}
  th{background:#e8e8e8;font-weight:bold;font-size:8.5pt;padding:4px 6px;border:1px solid #666;text-align:center}
  td{font-size:8.5pt;padding:3px 6px;border:1px solid #ccc}
  td.r{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  td.cod{width:70px;text-align:center}
  th:last-child{width:140px}
  tr.sec td{background:#e8e8e8;font-weight:bold;border:1px solid #666;text-transform:uppercase}
  tr.tot td{font-weight:bold;background:#f0f0f0;border:1px solid #666}
  tr.sp td{border:none;height:8px;padding:0}
  tr.final td{font-weight:bold;background:#e8e8e8;border:1px solid #666;border-top:2px solid #000;border-bottom:3px double #000;padding:5px 6px}
  td.res{font-style:italic}
  .firmas{display:flex;justify-content:space-around;margin-top:70px}
  .firmas div{width:38%;border-top:1px solid #000;text-align:center;padding-top:4px;font-size:8.5pt}
  .gen{margin-top:18px;font-size:7pt;color:#666;text-align:right}
  @media print{.toolbar{display:none}@page{size:letter portrait;margin:12mm}body{padding:0}}
</style></head><body>
<div class="toolbar">
  <button class="btn-print" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
  <button class="btn-close" onclick="window.close()">✕ Cerrar</button>
</div>
<div class="enc">
  ${empresaNombre ? `<div class="emp">${esc(empresaNombre)}</div>` : ''}
  <h1>Balance General</h1>
  <div class="per">${corte}</div>
  <div class="exp">(Cifras expresadas en Quetzales)</div>
</div>
<table>
  <thead><tr><th>Código</th><th>Cuenta</th><th>Saldo</th></tr></thead>
  <tbody>
    ${seccion('ACTIVO', filas(cActivos), totAct)}
    ${seccion('PASIVO', filas(cPasivos), totPas)}
    ${seccion('CAPITAL', filas(cCapital) + `<tr><td class="cod">—</td><td class="cta res">${utilidad>=0 ? 'Utilidad del ejercicio' : 'Pérdida del ejercicio'}</td><td class="r">${fmt(utilidad)}</td></tr>`, totCap+utilidad)}
    <tr class="final"><td></td><td>TOTAL PASIVO + CAPITAL</td><td class="r">${fmt(totPasCap)}</td></tr>
  </tbody>
</table>
<div class="firmas"><div>Contador</div><div>Propietario / Representante Legal</div></div>
<div class="gen">Generado: ${new Date().toLocaleDateString('es-GT', { day:'2-digit', month:'2-digit', year:'numeric' })}</div>
</body></html>`)
    w.document.close()
  }

  return (
    <div style={{ maxWidth:'580px' }}>
      {/* Selector de año */}
      {anos.length > 0 && (
        <div style={{ display:'flex', gap:'6px', marginBottom:'8px', flexWrap:'wrap' }}>
          {anos.map(y => (
            <button key={y} onClick={() => handleSetAno(y)} style={{
              padding:'5px 16px', borderRadius:'7px', border:'none', fontSize:'13px',
              fontWeight: ano===y ? '700':'400',
              background: ano===y ? 'var(--accent)' : 'var(--inner-bg)',
              color: ano===y ? '#fff' : 'var(--text-muted)', cursor:'pointer',
            }}>{y}</button>
          ))}
        </div>
      )}
      {mesesDisp.length > 0 && (
        <div style={{ display:'flex', gap:'5px', marginBottom:'14px', flexWrap:'wrap' }}>
          {mesesDisp.map(m => (
            <button key={m} onClick={()=>handleSetMes(m)} style={{ padding:'4px 12px', borderRadius:'7px', border:'1px solid var(--border)', fontSize:'12px', fontWeight:meses.includes(m)?'700':'400', background:meses.includes(m)?'var(--accent-soft)':'transparent', color:meses.includes(m)?'var(--accent)':'var(--text-muted)', cursor:'pointer' }}>{MESES_ES[m-1]}</button>
          ))}
        </div>
      )}
      <div style={{ display:'flex', justifyContent:'flex-end', marginBottom:'16px' }}>
        <button onClick={handlePDFBalance} style={{ padding:'7px 14px', borderRadius:'8px', border:'1.5px solid var(--accent)', background:'transparent', color:'var(--accent)', fontWeight:'600', fontSize:'12px', cursor:'pointer' }}>Descargar PDF</button>
      </div>
      <div style={{ textAlign:'center', marginBottom:'24px' }}>
        <div style={{ fontSize:'15px', fontWeight:'700', color:'var(--text-1)', textTransform:'uppercase', letterSpacing:'0.04em' }}>Balance General</div>
        <div style={{ fontSize:'12px', color:'var(--text-muted)' }}>{mesCutoff !== null ? `Al ${MESES_ES[mesCutoff-1]} ${ano}` : `Enero – Diciembre ${ano}`}</div>
      </div>

      <Seccion titulo="Activos"  rows={cActivos} tot={totAct} color="#16a34a" borderColor="#16a34a40" />
      <Seccion titulo="Pasivos"  rows={cPasivos} tot={totPas} color="#dc2626" borderColor="#dc262640" />
      <Seccion titulo="Capital"  rows={cCapital} tot={totCap+utilidad} color="#7c3aed" borderColor="#7c3aed40"
        extra={
          <tr onClick={() => setDetalle({ utilidad:true })} title="Ver cómo se forma el resultado" {...filaHover}
            style={{ borderBottom:'1px solid var(--border)', cursor:'pointer' }}>
            <td style={{ padding:'7px 12px', fontSize:'12px', color:'var(--text-muted)', fontFamily:'monospace' }}>—</td>
            <td style={{ padding:'7px 12px', fontSize:'13px', fontStyle:'italic' }}>{utilidad>=0 ? 'Utilidad del ejercicio':'Pérdida del ejercicio'}</td>
            <td style={{ padding:'7px 12px', fontSize:'13px', textAlign:'right', color: utilidad>=0 ? '#16a34a':'#dc2626' }}>{Q(utilidad)}</td>
          </tr>
        }
      />

      <div style={{ marginTop:'8px' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'10px' }}>
          <span style={{ fontSize:'11px', fontWeight:'700', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.08em' }}>Resumen</span>
          <button onClick={() => {
            const txt = `TOTAL ACTIVO         ${Qp(totAct)}\n\nTOTAL PASIVO         ${Qp(totPas)}\nTOTAL PATRIMONIO     ${Qp(totCap+utilidad)}\n\nPASIVO + PATRIMONIO  ${Qp(totPasCap)}`
            navigator.clipboard.writeText(txt)
          }} title="Copiar al portapapeles" style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', padding:'4px', lineHeight:1 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
            </svg>
          </button>
        </div>
        <div style={{ background:'var(--inner-bg)', borderRadius:'12px', padding:'18px 20px', fontFamily:'monospace' }}>
          <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'14px' }}>
            <span style={{ fontSize:'12px', fontWeight:'700', color:'var(--text-1)', letterSpacing:'0.04em' }}>TOTAL ACTIVO</span>
            <span style={{ fontSize:'13px', fontWeight:'700', color:'var(--text-1)' }}>{Qp(totAct)}</span>
          </div>
          <div style={{ borderTop:'1px solid var(--border)', paddingTop:'12px', marginBottom:'6px', display:'flex', justifyContent:'space-between' }}>
            <span style={{ fontSize:'12px', color:'var(--text-muted)', letterSpacing:'0.04em' }}>TOTAL PASIVO</span>
            <span style={{ fontSize:'12px', color:'var(--text-1)' }}>{Qp(totPas)}</span>
          </div>
          <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'14px' }}>
            <span style={{ fontSize:'12px', color:'var(--text-muted)', letterSpacing:'0.04em' }}>TOTAL PATRIMONIO</span>
            <span style={{ fontSize:'12px', color:'var(--text-1)' }}>{Qp(totCap+utilidad)}</span>
          </div>
          <div style={{ borderTop:'1px solid var(--border)', paddingTop:'12px', display:'flex', justifyContent:'space-between' }}>
            <span style={{ fontSize:'12px', fontWeight:'700', color:'var(--text-muted)', letterSpacing:'0.04em' }}>PASIVO + PATRIMONIO</span>
            <span style={{ fontSize:'13px', fontWeight:'700', color:'var(--accent)' }}>{Qp(totPasCap)}</span>
          </div>
        </div>
      </div>
      {detalle && (
        <DetalleCuentaModal detalle={detalle} asientos={activosAno} cuentas={cuentas}
          subtitulo={mesCutoff !== null ? `Enero – ${MESES_ES[mesCutoff-1]} ${ano}` : `Enero – Diciembre ${ano}`}
          onClose={() => setDetalle(null)} />
      )}
    </div>
  )
}

// ── MÓDULO 8: BITÁCORA ───────────────────────────────────────────────────────

const CAMPO_LABELS = {
  fecha:'Fecha', tipo:'Tipo', descripcion:'Descripción',
  no_factura:'No. Factura', nit:'NIT', total:'Total',
  base_imponible:'Base imponible', iva:'IVA', estado:'Estado',
}

const TIPO_LABELS = { GENERAL:'General', VENTA:'Venta', COMPRA:'Compra' }

function BitacoraDetalle({ r, cuentas }) {
  const antes   = r.datos_antes  || {}
  const despues = r.datos_despues || {}

  const norm = v => (v === null || v === undefined) ? '' : String(v)
  const fmtQ = v => v > 0 ? `Q ${Number(v).toLocaleString('es-GT',{minimumFractionDigits:2})}` : '—'
  const fmtCampo = (k, v) => {
    if (norm(v) === '') return '—'
    if (['total','base_imponible','iva'].includes(k)) return `Q ${Number(v).toLocaleString('es-GT',{minimumFractionDigits:2})}`
    if (k === 'tipo') return TIPO_LABELS[v] || v
    return norm(v)
  }
  const cuentaNombre = id => {
    if (!id) return '—'
    const c = cuentas.find(c => c.id === id)
    return c ? `${c.codigo} — ${c.nombre}` : '—'
  }
  const lineaNombre = l => l.conta_cuentas
    ? `${l.conta_cuentas.codigo} — ${l.conta_cuentas.nombre}`
    : cuentaNombre(l.cuenta_id)

  const muted = { fontSize:'11px', color:'var(--text-muted)', fontWeight:'600' }
  const sep   = { borderBottom:'1px solid var(--border)' }

  // ── ANULADO ──
  if (r.accion === 'ANULADO') {
    return (
      <div style={{ fontSize:'13px', color:'var(--text-muted)' }}>
        El asiento fue marcado como <strong style={{ color:'#ca8a04' }}>ANULADO</strong>.
      </div>
    )
  }

  // ── ELIMINADO ──
  if (r.accion === 'ELIMINADO') {
    const lineas = antes.lineas || antes.conta_lineas || []
    return (
      <div>
        <div style={{ fontSize:'11px', fontWeight:'700', color:'#dc2626', marginBottom:'10px', textTransform:'uppercase', letterSpacing:'0.05em' }}>
          Asiento eliminado
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'130px 1fr', gap:'6px 12px', marginBottom:'14px' }}>
          {Object.entries(CAMPO_LABELS).filter(([k]) => norm(antes[k]) !== '').map(([k, lbl]) => (
            <Fragment key={k}>
              <span style={muted}>{lbl}</span>
              <span style={{ fontSize:'12px', color:'var(--text-1)' }}>{fmtCampo(k, antes[k])}</span>
            </Fragment>
          ))}
        </div>
        {lineas.length > 0 && (
          <>
            <div style={{ ...muted, marginBottom:'6px', textTransform:'uppercase', letterSpacing:'0.05em' }}>Partidas</div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 80px 80px', gap:'4px', marginBottom:'4px' }}>
              <span style={muted}>Cuenta</span>
              <span style={{ ...muted, textAlign:'right' }}>Debe</span>
              <span style={{ ...muted, textAlign:'right' }}>Haber</span>
            </div>
            {lineas.map((l, i) => (
              <div key={i} style={{ display:'grid', gridTemplateColumns:'1fr 80px 80px', gap:'4px', padding:'5px 0', ...sep, fontSize:'12px' }}>
                <span style={{ color:'var(--text-1)' }}>{lineaNombre(l)}</span>
                <span style={{ textAlign:'right', color: l.debito > 0 ? 'var(--text-1)' : 'var(--text-muted)' }}>{fmtQ(l.debito)}</span>
                <span style={{ textAlign:'right', color: l.credito > 0 ? 'var(--text-1)' : 'var(--text-muted)' }}>{fmtQ(l.credito)}</span>
              </div>
            ))}
          </>
        )}
      </div>
    )
  }

  // ── EDITADO ──
  const camposEditados = Object.keys(CAMPO_LABELS).filter(k => norm(antes[k]) !== norm(despues[k]))
  const lineasA = antes.lineas || antes.conta_lineas || []
  const lineasD = despues.lineas || []
  const maxLen  = Math.max(lineasA.length, lineasD.length)

  const lineasCambiadas = Array(maxLen).fill(null).map((_, i) => {
    const la = lineasA[i], ld = lineasD[i]
    const igual = la && ld &&
      norm(la.cuenta_id) === norm(ld.cuenta_id) &&
      Number(la.debito)  === Number(ld.debito)  &&
      Number(la.credito) === Number(ld.credito)
    return { la, ld, igual, isNew: !la && !!ld, isRemoved: !!la && !ld, changed: la && ld && !igual }
  }).filter(x => !x.igual)

  if (camposEditados.length === 0 && lineasCambiadas.length === 0) {
    return <div style={{ fontSize:'12px', color:'var(--text-muted)' }}>Sin cambios detectados.</div>
  }

  return (
    <div>
      {camposEditados.length > 0 && (
        <>
          <div style={{ display:'grid', gridTemplateColumns:'130px 1fr 1fr', gap:'4px', marginBottom:'4px' }}>
            <span />
            <span style={{ ...muted, textTransform:'uppercase', letterSpacing:'0.05em' }}>Antes</span>
            <span style={{ ...muted, textTransform:'uppercase', letterSpacing:'0.05em' }}>Después</span>
          </div>
          {camposEditados.map(k => (
            <div key={k} style={{ display:'grid', gridTemplateColumns:'130px 1fr 1fr', gap:'4px 12px', padding:'5px 0', ...sep, alignItems:'center' }}>
              <span style={muted}>{CAMPO_LABELS[k]}</span>
              <span style={{ fontSize:'12px', color:'#dc2626', textDecoration:'line-through' }}>{fmtCampo(k, antes[k])}</span>
              <span style={{ fontSize:'12px', color:'#16a34a', fontWeight:'600' }}>{fmtCampo(k, despues[k])}</span>
            </div>
          ))}
        </>
      )}

      {lineasCambiadas.length > 0 && (
        <div style={{ marginTop: camposEditados.length > 0 ? '14px' : '0' }}>
          <div style={{ ...muted, textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'8px' }}>Partidas modificadas</div>
          <div style={{ display:'grid', gridTemplateColumns:'16px 1fr 80px 80px', gap:'4px', marginBottom:'4px' }}>
            <span /><span style={muted}>Cuenta</span>
            <span style={{ ...muted, textAlign:'right' }}>Debe</span>
            <span style={{ ...muted, textAlign:'right' }}>Haber</span>
          </div>
          {lineasCambiadas.map(({ la, ld, isNew, isRemoved, changed }, i) => (
            <Fragment key={i}>
              {la && (
                <div style={{ display:'grid', gridTemplateColumns:'16px 1fr 80px 80px', gap:'4px', padding:'4px 0', ...sep, fontSize:'12px' }}>
                  <span style={{ color:'#dc2626', fontWeight:'700' }}>−</span>
                  <span style={{ color:'#dc2626', textDecoration: isRemoved ? 'line-through' : 'none' }}>{lineaNombre(la)}</span>
                  <span style={{ textAlign:'right', color:'#dc2626' }}>{la.debito > 0 ? fmtQ(la.debito) : '—'}</span>
                  <span style={{ textAlign:'right', color:'#dc2626' }}>{la.credito > 0 ? fmtQ(la.credito) : '—'}</span>
                </div>
              )}
              {ld && (isNew || changed) && (
                <div style={{ display:'grid', gridTemplateColumns:'16px 1fr 80px 80px', gap:'4px', padding:'4px 0', ...sep, fontSize:'12px' }}>
                  <span style={{ color:'#16a34a', fontWeight:'700' }}>+</span>
                  <span style={{ color:'#16a34a' }}>{cuentaNombre(ld.cuenta_id)}</span>
                  <span style={{ textAlign:'right', color:'#16a34a' }}>{ld.debito > 0 ? fmtQ(ld.debito) : '—'}</span>
                  <span style={{ textAlign:'right', color:'#16a34a' }}>{ld.credito > 0 ? fmtQ(ld.credito) : '—'}</span>
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  )
}

function BitacoraTab({ auditoria, cuentas }) {
  const [expanded, setExpanded] = useState(null)
  const accionStyle = { EDITADO:['#dbeafe20','#2563eb'], ELIMINADO:['#fee2e220','#dc2626'], ANULADO:['#fef9c320','#ca8a04'] }

  return (
    <div>
      <div style={{ fontSize:'13px', color:'var(--text-muted)', marginBottom:'20px' }}>
        {auditoria.length} registros — del más reciente al más antiguo
      </div>
      <table style={{ width:'100%', borderCollapse:'collapse' }}>
        <thead>
          <tr style={{ borderBottom:'1px solid var(--border)' }}>
            {['Fecha y hora','Acción','Asiento',''].map(h=><th key={h} style={th()}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {auditoria.length===0 && <tr><td colSpan={4} style={{ padding:'36px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px' }}>La bitácora está vacía</td></tr>}
          {auditoria.map(r => {
            const [bg, color] = accionStyle[r.accion] || accionStyle.EDITADO
            const d = new Date(r.fecha)
            const fechaStr = d.toLocaleDateString('es-GT', { day:'2-digit', month:'2-digit', year:'numeric' })
            const horaStr  = d.toLocaleTimeString('es-GT', { hour:'2-digit', minute:'2-digit' })
            return (
              <Fragment key={r.id}>
                <tr style={{ borderBottom:'1px solid var(--border)' }}>
                  <td style={{ padding:'9px 10px', fontSize:'12px', color:'var(--text-muted)', whiteSpace:'nowrap' }}>{fechaStr} {horaStr}</td>
                  <td style={{ padding:'9px 10px' }}>
                    <span style={{ fontSize:'11px', fontWeight:'600', padding:'3px 8px', borderRadius:'20px', background:bg, color }}>{r.accion}</span>
                  </td>
                  <td style={{ padding:'9px 10px', fontSize:'13px' }}>{r.asiento_descripcion||'–'}</td>
                  <td style={{ padding:'9px 10px' }}>
                    {(r.datos_antes||r.datos_despues) && (
                      <button onClick={()=>setExpanded(expanded===r.id ? null : r.id)} style={btnSm()}>
                        {expanded===r.id ? 'Ocultar':'Ver detalle'}
                      </button>
                    )}
                  </td>
                </tr>
                {expanded===r.id && (
                  <tr style={{ background:'var(--inner-bg)', borderBottom:'1px solid var(--border)' }}>
                    <td colSpan={4} style={{ padding:'14px 20px' }}>
                      <BitacoraDetalle r={r} cuentas={cuentas} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── COMPONENTE PRINCIPAL ─────────────────────────────────────────────────────

function ISOTab({ empresaId, userId, cuentas = [], asientos = [] }) {
  const hoyAno = new Date().getFullYear()
  const ANOS = [hoyAno - 1, hoyAno, hoyAno + 1]

  const [ano, setAnoRaw]      = useState(() => parseInt(localStorage.getItem('iso_ano')) || hoyAno)
  const [datos, setDatos]     = useState(null)
  const [form, setForm]       = useState({ ingresos_brutos: '', activo_neto: '' })
  const [saving, setSaving]   = useState(false)
  const [loading, setLoading] = useState(true)

  const setAno = (y) => { setAnoRaw(y); localStorage.setItem('iso_ano', y) }

  const TRIMESTRES = [
    { q:1, label:'1er Trimestre', periodo:'Enero – Marzo',        vence:`31/01/${ano}` },
    { q:2, label:'2do Trimestre', periodo:'Abril – Junio',        vence:`30/04/${ano}` },
    { q:3, label:'3er Trimestre', periodo:'Julio – Septiembre',   vence:`31/07/${ano}` },
    { q:4, label:'4to Trimestre', periodo:'Octubre – Diciembre',  vence:`31/10/${ano}` },
  ]

  const loadDatos = useCallback(async () => {
    setLoading(true)
    const { data } = await supabase.from('conta_iso')
      .select('*').eq('empresa_id', empresaId).eq('ano', ano).maybeSingle()
    setDatos(data || null)
    setForm({ ingresos_brutos: data?.ingresos_brutos ?? '', activo_neto: data?.activo_neto ?? '' })
    setLoading(false)
  }, [empresaId, ano])

  useEffect(() => { loadDatos() }, [loadDatos])

  const handleSave = async () => {
    setSaving(true)
    const payload = {
      empresa_id: empresaId, user_id: userId, ano,
      ingresos_brutos: parseFloat(form.ingresos_brutos) || 0,
      activo_neto:     parseFloat(form.activo_neto)     || 0,
    }
    if (datos) {
      await supabase.from('conta_iso').update(payload).eq('id', datos.id)
    } else {
      const { data } = await supabase.from('conta_iso').insert(payload).select().single()
      setDatos(data)
    }
    setSaving(false)
    loadDatos()
  }

  const handlePago = async (q, pagado) => {
    if (!datos) return
    const fecha = pagado
      ? new Date().toLocaleDateString('es-GT', { day:'2-digit', month:'2-digit', year:'numeric' })
      : null
    const upd = { [`pagado_q${q}`]: pagado, [`fecha_pago_q${q}`]: fecha }
    await supabase.from('conta_iso').update(upd).eq('id', datos.id)
    setDatos(prev => ({ ...prev, ...upd }))
  }

  const ingBrutos     = parseFloat(form.ingresos_brutos) || 0
  const actNeto       = parseFloat(form.activo_neto)     || 0
  const baseIngresos  = ingBrutos / 4
  const baseActivo    = actNeto   / 4
  const baseImponible = Math.max(baseIngresos, baseActivo)
  const isoTrimestral = baseImponible * 0.01
  const tieneBase     = ingBrutos > 0 || actNeto > 0

  // ── Referencia histórica del libro contable ──────────────────────────────
  const anosContables = [...new Set(asientos.map(a => new Date(a.fecha+'T00:00:00').getFullYear()))].sort((a,b) => b-a)
  const resumenAnos = anosContables.map(y => {
    // Ingresos: solo ese año
    const asentosAno = asientos.filter(a => a.estado==='ACTIVO' && new Date(a.fecha+'T00:00:00').getFullYear()===y)
    const smIng = {}
    asentosAno.forEach(a => (a.conta_lineas||[]).forEach(l => {
      if (!smIng[l.cuenta_id]) smIng[l.cuenta_id] = { deb:0, cre:0 }
      smIng[l.cuenta_id].deb += parseFloat(l.debito)||0
      smIng[l.cuenta_id].cre += parseFloat(l.credito)||0
    }))
    const totalIngresos = cuentas.filter(c=>c.tipo==='INGRESO')
      .reduce((s,c) => { const m=smIng[c.id]||{deb:0,cre:0}; return s+(m.cre-m.deb) }, 0)

    // Activos: acumulado hasta fin de ese año
    const asentosHasta = asientos.filter(a => a.estado==='ACTIVO' && new Date(a.fecha+'T00:00:00').getFullYear()<=y)
    const smAct = {}
    asentosHasta.forEach(a => (a.conta_lineas||[]).forEach(l => {
      if (!smAct[l.cuenta_id]) smAct[l.cuenta_id] = { deb:0, cre:0 }
      smAct[l.cuenta_id].deb += parseFloat(l.debito)||0
      smAct[l.cuenta_id].cre += parseFloat(l.credito)||0
    }))
    const totalActivos = cuentas.filter(c=>c.tipo==='ACTIVO')
      .reduce((s,c) => { const m=smAct[c.id]||{deb:0,cre:0}; return s+(m.deb-m.cre) }, 0)

    return { year:y, ingresos:totalIngresos, activos:totalActivos }
  })

  const cardStyle  = { background:'var(--card-bg)', borderRadius:'12px', border:'1px solid var(--border)', padding:'20px', marginBottom:'20px' }
  const labelStyle = { fontSize:'12px', fontWeight:'700', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'16px' }

  return (
    <div style={{ display:'flex', gap:'24px', alignItems:'flex-start', maxWidth:'900px' }}>
      {/* ── Columna izquierda: formulario ISO ─────────────────────────── */}
      <div style={{ flex:1, minWidth:0 }}>
        {/* Selector año */}
        <div style={{ display:'flex', gap:'6px', marginBottom:'24px', flexWrap:'wrap' }}>
          {ANOS.map(y => (
            <button key={y} onClick={() => setAno(y)} style={{
              padding:'6px 18px', borderRadius:'8px', border:'none', fontSize:'13px',
              fontWeight: ano===y ? '600' : '400',
              background: ano===y ? 'var(--accent)' : 'var(--inner-bg)',
              color: ano===y ? '#fff' : 'var(--text-muted)', cursor:'pointer',
            }}>{y}</button>
          ))}
        </div>

        {loading ? (
          <div style={{ color:'var(--text-muted)', fontSize:'13px' }}>Cargando…</div>
        ) : (
          <>
            {/* Bloque 1: Datos base */}
            <div style={cardStyle}>
              <div style={labelStyle}>Datos base — ISR {ano - 1}</div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'14px', marginBottom:'16px' }}>
                {[
                  { label:'Ingresos Brutos Anuales', key:'ingresos_brutos' },
                  { label:'Activo Neto',              key:'activo_neto' },
                ].map(({ label, key }) => (
                  <div key={key}>
                    <div style={{ fontSize:'12px', color:'var(--text-muted)', marginBottom:'6px' }}>{label}</div>
                    <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                      <span style={{ fontSize:'13px', color:'var(--text-muted)' }}>Q</span>
                      <input type="number" min="0" step="0.01" value={form[key]}
                        onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))}
                        style={{ flex:1, padding:'8px 10px', borderRadius:'8px', border:'1px solid var(--border)', background:'var(--inner-bg)', color:'var(--text-1)', fontSize:'14px' }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <button onClick={handleSave} disabled={saving} style={{
                padding:'8px 20px', borderRadius:'8px', border:'none', fontSize:'13px',
                fontWeight:'600', background:'var(--accent)', color:'#fff', cursor:'pointer',
                opacity: saving ? 0.7 : 1,
              }}>
                {saving ? 'Guardando…' : 'Guardar'}
              </button>
            </div>

            {/* Bloque 2: Cálculo */}
            {tieneBase && (
              <div style={cardStyle}>
                <div style={labelStyle}>Cálculo ISO {ano}</div>
                <div style={{ display:'flex', flexDirection:'column', gap:'10px' }}>
                  {[
                    { label:'Base Ingresos  =  Ingresos Brutos ÷ 4', valor:baseIngresos, resalt: baseIngresos >= baseActivo && ingBrutos > 0 },
                    { label:'Base Activo    =  Activo Neto ÷ 4',      valor:baseActivo,   resalt: baseActivo > baseIngresos },
                  ].map(({ label, valor, resalt }) => (
                    <div key={label} style={{
                      display:'flex', justifyContent:'space-between', alignItems:'center',
                      padding:'10px 14px', borderRadius:'8px',
                      background: resalt ? 'var(--accent-soft)' : 'var(--inner-bg)',
                      border: resalt ? '1px solid var(--accent)' : '1px solid transparent',
                    }}>
                      <span style={{ fontSize:'13px', color: resalt ? 'var(--accent)' : 'var(--text-muted)', fontFamily:'monospace' }}>{label}</span>
                      <span style={{ fontSize:'14px', fontWeight: resalt ? '700' : '500', color: resalt ? 'var(--accent)' : 'var(--text-1)' }}>{Qp(valor)}</span>
                    </div>
                  ))}
                  <div style={{ borderTop:'1px solid var(--border)', marginTop:'4px', paddingTop:'12px', display:'flex', flexDirection:'column', gap:'8px' }}>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'12px 14px', borderRadius:'10px', background:'var(--accent-soft)', border:'2px solid var(--accent)' }}>
                      <span style={{ fontSize:'13px', fontWeight:'700', color:'var(--accent)' }}>Base Imponible (la mayor)</span>
                      <span style={{ fontSize:'17px', fontWeight:'800', color:'var(--accent)' }}>{Qp(baseImponible)}</span>
                    </div>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'12px 14px', borderRadius:'10px', background:'var(--inner-bg)', border:'1px solid var(--border)' }}>
                      <span style={{ fontSize:'13px', color:'var(--text-muted)' }}>ISO Trimestral  =  Base Imponible × 1%</span>
                      <span style={{ fontSize:'15px', fontWeight:'700', color:'var(--text-1)' }}>{Qp(isoTrimestral)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Bloque 3: Control de pagos */}
            {datos && tieneBase && (
              <div style={cardStyle}>
                <div style={labelStyle}>Control de Pagos {ano}</div>
                <div style={{ display:'flex', flexDirection:'column', gap:'10px' }}>
                  {TRIMESTRES.map(({ q, label, periodo, vence }) => {
                    const pagado    = datos?.[`pagado_q${q}`]
                    const fechaPago = datos?.[`fecha_pago_q${q}`]
                    return (
                      <div key={q} style={{
                        display:'flex', alignItems:'center', justifyContent:'space-between',
                        padding:'14px 16px', borderRadius:'10px', gap:'12px',
                        border: pagado ? '1px solid #16a34a' : '1px solid var(--border)',
                        background: pagado ? 'rgba(22,163,74,0.06)' : 'var(--inner-bg)',
                      }}>
                        <div style={{ display:'flex', flexDirection:'column', gap:'3px' }}>
                          <span style={{ fontSize:'13px', fontWeight:'600', color: pagado ? '#16a34a' : 'var(--text-1)' }}>{label}</span>
                          <span style={{ fontSize:'11px', color:'var(--text-muted)' }}>{periodo}  ·  Vence: {vence}</span>
                          {pagado && fechaPago && (
                            <span style={{ fontSize:'11px', color:'#16a34a' }}>Pagado el {fechaPago}</span>
                          )}
                        </div>
                        <div style={{ display:'flex', alignItems:'center', gap:'12px', flexShrink:0 }}>
                          <span style={{ fontSize:'14px', fontWeight:'700', color:'var(--text-1)' }}>{Qp(isoTrimestral)}</span>
                          <button onClick={() => handlePago(q, !pagado)} style={{
                            padding:'6px 14px', borderRadius:'7px', border:'none', fontSize:'12px',
                            fontWeight:'600', cursor:'pointer', whiteSpace:'nowrap',
                            background: pagado ? 'rgba(22,163,74,0.15)' : 'var(--accent)',
                            color: pagado ? '#16a34a' : '#fff',
                          }}>
                            {pagado ? 'Pagado' : 'Marcar pagado'}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div style={{ marginTop:'14px', paddingTop:'14px', borderTop:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <span style={{ fontSize:'13px', color:'var(--text-muted)' }}>Total ISO Anual {ano}</span>
                  <span style={{ fontSize:'16px', fontWeight:'800', color:'var(--text-1)' }}>{Qp(isoTrimestral * 4)}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Columna derecha: referencia histórica ─────────────────────── */}
      {resumenAnos.length > 0 && (
        <div style={{ width:'340px', flexShrink:0, position:'sticky', top:'16px' }}>
          <div style={{ background:'var(--card-bg)', borderRadius:'12px', border:'1px solid var(--border)', padding:'20px' }}>
            <div style={labelStyle}>Referencia histórica</div>
            <div style={{ fontSize:'11px', color:'var(--text-muted)', marginBottom:'14px' }}>
              Del libro contable · Haz clic en un año para pre-llenar el formulario
            </div>
            <table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead>
                <tr style={{ borderBottom:'1px solid var(--border)' }}>
                  <th style={{ textAlign:'left',  fontSize:'10px', fontWeight:'700', color:'var(--text-muted)', padding:'0 0 8px 0', textTransform:'uppercase' }}>Año</th>
                  <th style={{ textAlign:'right', fontSize:'10px', fontWeight:'700', color:'var(--text-muted)', padding:'0 0 8px 0 24px', textTransform:'uppercase' }}>Ingresos</th>
                  <th style={{ textAlign:'right', fontSize:'10px', fontWeight:'700', color:'var(--text-muted)', padding:'0 0 8px 0 20px', textTransform:'uppercase' }}>Activos</th>
                </tr>
              </thead>
              <tbody>
                {resumenAnos.map(({ year, ingresos, activos }) => {
                  const esCandidato = year === ano - 1
                  return (
                    <tr
                      key={year}
                      onClick={() => setForm({ ingresos_brutos: ingresos.toFixed(2), activo_neto: activos.toFixed(2) })}
                      style={{
                        borderBottom:'1px solid var(--border)', cursor:'pointer',
                        background: esCandidato ? 'var(--accent-soft)' : 'transparent',
                        transition:'background 0.1s',
                      }}
                    >
                      <td style={{ padding:'10px 0', fontSize:'13px', fontWeight: esCandidato ? '700' : '500', color: esCandidato ? 'var(--accent)' : 'var(--text-1)', whiteSpace:'nowrap' }}>
                        {year}
                        {esCandidato && <span style={{ fontSize:'10px', marginLeft:'7px', color:'var(--accent)', fontWeight:'600', background:'var(--accent-soft)', padding:'1px 6px', borderRadius:'4px' }}>base</span>}
                      </td>
                      <td style={{ padding:'10px 0 10px 24px', fontSize:'12px', textAlign:'right', color:'var(--text-1)', fontFamily:'monospace', whiteSpace:'nowrap' }}>{Qp(ingresos)}</td>
                      <td style={{ padding:'10px 0 10px 20px', fontSize:'12px', textAlign:'right', color:'var(--text-1)', fontFamily:'monospace', whiteSpace:'nowrap' }}>{Qp(activos)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div style={{ marginTop:'12px', fontSize:'10px', color:'var(--text-muted)', lineHeight:'1.5' }}>
              Ingresos = Est. Resultados anual<br/>Activos = Balance acumulado a fin de año
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function ISRTab({ empresaId, userId, cuentas = [], asientos = [], empresaNombre = '' }) {
  const hoyAno = new Date().getFullYear()
  const ANOS   = [hoyAno - 1, hoyAno, hoyAno + 1]

  const [ano, setAnoRaw]  = useState(() => parseInt(localStorage.getItem('isr_ano')) || hoyAno)
  const setAno = (y) => { setAnoRaw(y); localStorage.setItem('isr_ano', y) }

  const [datos,   setDatos]   = useState(null)
  const [bases,   setBases]   = useState({ q1:'', q2:'', q3:'', q4:'' })
  const [saving,  setSaving]  = useState({ q1:false, q2:false, q3:false, q4:false })
  const [loading, setLoading] = useState(true)

  const TRIMS = [
    { q:'q1', label:'1er Trimestre', periodo:'Enero – Marzo',        vence:`30/04/${ano}`,     meses:[1,2,3]  },
    { q:'q2', label:'2do Trimestre', periodo:'Abril – Junio',        vence:`31/07/${ano}`,     meses:[4,5,6]  },
    { q:'q3', label:'3er Trimestre', periodo:'Julio – Septiembre',   vence:`31/10/${ano}`,     meses:[7,8,9]  },
    { q:'q4', label:'4to Trimestre', periodo:'Octubre – Diciembre',  vence:`31/01/${ano+1}`,   meses:[10,11,12] },
  ]

  const loadDatos = useCallback(async () => {
    setLoading(true)
    const { data } = await supabase.from('conta_isr')
      .select('*').eq('empresa_id', empresaId).eq('ano', ano).maybeSingle()
    setDatos(data || null)
    setBases({ q1: data?.base_q1??'', q2: data?.base_q2??'', q3: data?.base_q3??'', q4: data?.base_q4??'' })
    setLoading(false)
  }, [empresaId, ano])

  useEffect(() => { loadDatos() }, [loadDatos])

  const handleSaveQ = async (q) => {
    setSaving(p => ({ ...p, [q]:true }))
    const base = parseFloat(bases[q]) || 0
    let newDatos
    if (datos) {
      await supabase.from('conta_isr').update({ [`base_${q}`]:base }).eq('id', datos.id)
      newDatos = { ...datos, [`base_${q}`]:base }
    } else {
      const { data } = await supabase.from('conta_isr')
        .insert({ empresa_id:empresaId, user_id:userId, ano, base_q1:0, base_q2:0, base_q3:0, base_q4:0, [`base_${q}`]:base })
        .select().single()
      newDatos = data
    }
    setDatos(newDatos)
    setSaving(p => ({ ...p, [q]:false }))
  }

  const handlePago = async (q, pagado) => {
    if (!datos) return
    const fecha = pagado ? new Date().toLocaleDateString('es-GT', { day:'2-digit', month:'2-digit', year:'numeric' }) : null
    const upd = { [`pagado_${q}`]:pagado, [`fecha_pago_${q}`]:fecha }
    await supabase.from('conta_isr').update(upd).eq('id', datos.id)
    setDatos(prev => ({ ...prev, ...upd }))
  }

  const totalISR = TRIMS.reduce((s,{q}) => s + (parseFloat(bases[q])||0)*0.25, 0)

  // ── PDF ──────────────────────────────────────────────────────────────────
  const handlePDF = () => {
    const doc = initPDF('DECLARACIÓN ISR TRIMESTRAL', `Año ${ano}`, empresaNombre)
    autoTable(doc, {
      startY: 50,
      head: [['Trimestre','Período','Vence','Renta Imponible','ISR (25%)','Estado']],
      body: TRIMS.map(({ q, label, periodo, vence }) => {
        const base    = parseFloat(datos?.[`base_${q}`])||0
        const pagado  = datos?.[`pagado_${q}`]
        const fpago   = datos?.[`fecha_pago_${q}`]
        return [label, periodo, vence, Qp(base), Qp(base*0.25), pagado ? `Pagado ${fpago||''}` : 'Pendiente']
      }),
      foot: [['','','','Total ISR Anual', Qp(totalISR), '']],
      headStyles: tblHead, bodyStyles: tblBody, alternateRowStyles: tblAlt, footStyles: tblTotal,
      didParseCell: (d) => {
        if (d.section==='body' && d.column.index===5 && d.cell.raw?.startsWith('Pagado'))
          d.cell.styles.textColor = [22,163,74]
      },
    })
    doc.save(`isr-trimestral-${ano}.pdf`)
  }

  const cardStyle  = { background:'var(--card-bg)', borderRadius:'12px', border:'1px solid var(--border)', padding:'20px', marginBottom:'16px' }
  const labelStyle = { fontSize:'12px', fontWeight:'700', color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'14px' }

  return (
    <div style={{ maxWidth:'600px' }}>
        {/* Año + PDF */}
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'24px' }}>
          <div style={{ display:'flex', gap:'6px' }}>
            {ANOS.map(y => (
              <button key={y} onClick={() => setAno(y)} style={{
                padding:'6px 18px', borderRadius:'8px', border:'none', fontSize:'13px',
                fontWeight: ano===y?'600':'400',
                background: ano===y?'var(--accent)':'var(--inner-bg)',
                color: ano===y?'#fff':'var(--text-muted)', cursor:'pointer',
              }}>{y}</button>
            ))}
          </div>
          <button onClick={handlePDF} style={{
            display:'flex', alignItems:'center', gap:'6px',
            padding:'7px 16px', borderRadius:'8px', border:'1px solid var(--border)',
            fontSize:'13px', fontWeight:'500', background:'var(--inner-bg)', color:'var(--text-1)', cursor:'pointer',
          }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            Descargar PDF
          </button>
        </div>

        {loading ? (
          <div style={{ color:'var(--text-muted)', fontSize:'13px' }}>Cargando…</div>
        ) : (
          <>
            {TRIMS.map(({ q, label, periodo, vence }) => {
              const base     = parseFloat(bases[q]) || 0
              const isr      = base * 0.25
              const pagado   = datos?.[`pagado_${q}`]
              const fechaPago= datos?.[`fecha_pago_${q}`]
              return (
                <div key={q} style={{ ...cardStyle, border: pagado ? '1px solid #16a34a' : '1px solid var(--border)', background: pagado ? 'rgba(22,163,74,0.04)' : 'var(--card-bg)' }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'14px' }}>
                    <div>
                      <div style={{ fontSize:'13px', fontWeight:'700', color: pagado?'#16a34a':'var(--text-1)', marginBottom:'2px' }}>{label}</div>
                      <div style={{ fontSize:'11px', color:'var(--text-muted)' }}>{periodo}  ·  Vence: {vence}</div>
                    </div>
                    {pagado && <span style={{ fontSize:'11px', color:'#16a34a', fontWeight:'600', background:'rgba(22,163,74,0.1)', padding:'3px 10px', borderRadius:'20px' }}>Pagado {fechaPago||''}</span>}
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:'12px', alignItems:'end' }}>
                    <div>
                      <div style={{ fontSize:'11px', color:'var(--text-muted)', marginBottom:'5px' }}>Renta Imponible</div>
                      <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                        <span style={{ fontSize:'13px', color:'var(--text-muted)' }}>Q</span>
                        <input type="number" min="0" step="0.01" value={bases[q]}
                          onChange={e => setBases(p => ({ ...p, [q]:e.target.value }))}
                          style={{ flex:1, padding:'7px 10px', borderRadius:'8px', border:'1px solid var(--border)', background:'var(--inner-bg)', color:'var(--text-1)', fontSize:'14px' }}
                        />
                      </div>
                    </div>
                    <button onClick={() => handleSaveQ(q)} disabled={saving[q]} style={{
                      padding:'7px 16px', borderRadius:'8px', border:'none', fontSize:'12px',
                      fontWeight:'600', background:'var(--accent)', color:'#fff', cursor:'pointer',
                      opacity: saving[q]?0.7:1,
                    }}>
                      {saving[q] ? '…' : 'Guardar'}
                    </button>
                  </div>
                  {base > 0 && (
                    <div style={{ marginTop:'14px', paddingTop:'14px', borderTop:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                      <div>
                        <span style={{ fontSize:'12px', color:'var(--text-muted)' }}>ISR (25%) = </span>
                        <span style={{ fontSize:'16px', fontWeight:'800', color:'var(--accent)' }}>{Qp(isr)}</span>
                      </div>
                      <button onClick={() => handlePago(q, !pagado)} style={{
                        padding:'6px 14px', borderRadius:'7px', border:'none', fontSize:'12px',
                        fontWeight:'600', cursor:'pointer',
                        background: pagado?'rgba(22,163,74,0.15)':'var(--accent)',
                        color: pagado?'#16a34a':'#fff',
                      }}>
                        {pagado ? 'Pagado' : 'Marcar pagado'}
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
            {totalISR > 0 && (
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'16px 20px', background:'var(--inner-bg)', borderRadius:'12px', border:'1px solid var(--border)' }}>
                <span style={{ fontSize:'13px', color:'var(--text-muted)' }}>Total ISR Anual {ano}</span>
                <span style={{ fontSize:'17px', fontWeight:'800', color:'var(--text-1)' }}>{Qp(totalISR)}</span>
              </div>
            )}
          </>
        )}
    </div>
  )
}

// ── MÓDULO 9: NOTAS ──────────────────────────────────────────────────────────

function NotasTab({ empresaId, userId }) {
  const [notas, setNotas]         = useState([])
  const [loading, setLoading]     = useState(true)
  const [modalNota, setModalNota] = useState(null) // null cerrado | {} nueva | nota existente
  const [form, setForm]           = useState({ texto:'', relacionado:'' })
  const [saving, setSaving]       = useState(false)
  const [delTarget, setDelTarget] = useState(null)
  const [loadError, setLoadError] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.from('conta_notas')
      .select('*').eq('empresa_id', empresaId)
      .order('fijada', { ascending:false })
      .order('created_at', { ascending:false })
    setLoadError(error ? error.message : null)
    setNotas(data || [])
    setLoading(false)
  }, [empresaId])

  useEffect(() => { load() }, [load])

  const openNueva  = () => { setForm({ texto:'', relacionado:'' }); setModalNota({}) }
  const openEditar = (n) => { setForm({ texto:n.texto, relacionado:n.relacionado||'' }); setModalNota(n) }

  const handleSave = async () => {
    if (!form.texto.trim()) return
    setSaving(true)
    if (modalNota?.id) {
      await supabase.from('conta_notas').update({
        texto: form.texto.trim(), relacionado: form.relacionado.trim(), updated_at: new Date().toISOString(),
      }).eq('id', modalNota.id)
    } else {
      await supabase.from('conta_notas').insert({
        empresa_id: empresaId, user_id: userId,
        texto: form.texto.trim(), relacionado: form.relacionado.trim(),
      })
    }
    setSaving(false)
    setModalNota(null)
    load()
  }

  const handleDelete = async (n) => {
    await supabase.from('conta_notas').delete().eq('id', n.id)
    setDelTarget(null)
    load()
  }

  const togglePin = async (n) => {
    await supabase.from('conta_notas').update({ fijada: !n.fijada }).eq('id', n.id)
    load()
  }

  const fmtFecha = (iso) => new Date(iso).toLocaleDateString('es-GT', { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })

  const RELACIONADO_OPCIONES = TABS_LIST.filter(t => !['NOTAS','BITACORA'].includes(t.key)).map(t => t.label)

  return (
    <div style={{ maxWidth:'640px' }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'20px' }}>
        <div style={{ fontSize:'15px', fontWeight:'700', color:'var(--text-1)' }}>Notas</div>
        <button onClick={openNueva} style={btn('primary')}>+ Nueva nota</button>
      </div>

      {loadError && (
        <div style={{ marginBottom:'16px', padding:'12px 16px', background:'#fee2e2', borderRadius:'10px', border:'1px solid #fca5a5', fontSize:'13px', color:'#dc2626' }}>
          Error al cargar notas: {loadError}
        </div>
      )}
      {loading ? (
        <div style={{ textAlign:'center', padding:'40px', color:'var(--text-muted)', fontSize:'13px' }}>Cargando…</div>
      ) : notas.length === 0 ? (
        <div style={{ textAlign:'center', padding:'40px', color:'var(--text-muted)', fontSize:'13px' }}>
          Sin notas todavía. Usa "+ Nueva nota" para anotar algo sobre esta empresa.
        </div>
      ) : (
        <div style={{ display:'flex', flexDirection:'column', gap:'10px' }}>
          {notas.map(n => (
            <div key={n.id} style={{
              background:'var(--card-bg)', border:'1px solid var(--border)', borderRadius:'12px',
              padding:'14px 16px', borderLeft: n.fijada ? '3px solid var(--accent)' : '1px solid var(--border)',
            }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:'10px', marginBottom:'8px' }}>
                <div style={{ display:'flex', gap:'8px', alignItems:'center', flexWrap:'wrap' }}>
                  {n.relacionado && (
                    <span style={{ fontSize:'10px', fontWeight:'700', color:'var(--accent)', background:'var(--accent-soft)', padding:'2px 8px', borderRadius:'6px', textTransform:'uppercase', letterSpacing:'0.04em' }}>{n.relacionado}</span>
                  )}
                  <span style={{ fontSize:'11px', color:'var(--text-muted)' }}>{fmtFecha(n.created_at)}</span>
                </div>
                <div style={{ display:'flex', gap:'4px', flexShrink:0 }}>
                  <button onClick={()=>togglePin(n)} title={n.fijada ? 'Desfijar' : 'Fijar'} style={{ background:'none', border:'none', cursor:'pointer', padding:'2px', color: n.fijada ? 'var(--accent)' : 'var(--text-muted)' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill={n.fijada ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"><path d="M12 2l1.5 5.5L19 9l-4 3.5L16 18l-4-3-4 3 1-5.5-4-3.5 5.5-1.5z"/></svg>
                  </button>
                  <button onClick={()=>openEditar(n)} style={btnSm()}>Editar</button>
                  <button onClick={()=>setDelTarget(n)} style={btnSm('danger')}>Eliminar</button>
                </div>
              </div>
              <div style={{ fontSize:'13.5px', color:'var(--text-1)', whiteSpace:'pre-wrap', lineHeight:1.5 }}>{n.texto}</div>
            </div>
          ))}
        </div>
      )}

      {modalNota && (
        <Modal title={modalNota.id ? 'Editar nota' : 'Nueva nota'} onClose={()=>setModalNota(null)}>
          <div style={{ display:'flex', flexDirection:'column', gap:'14px' }}>
            <Field label="Relacionado con (opcional)">
              <input list="notas-relacionado-opts" value={form.relacionado} onChange={e=>setForm(f=>({...f, relacionado:e.target.value}))} placeholder="Ej. Est. Resultados · Q1 2025" style={inp()} />
              <datalist id="notas-relacionado-opts">
                {RELACIONADO_OPCIONES.map(o => <option key={o} value={o} />)}
              </datalist>
            </Field>
            <Field label="Nota">
              <textarea value={form.texto} onChange={e=>setForm(f=>({...f, texto:e.target.value}))} rows={5} style={{ ...inp(), resize:'vertical', fontFamily:'inherit' }} autoFocus />
            </Field>
            <div style={{ display:'flex', justifyContent:'flex-end', gap:'8px' }}>
              <button onClick={()=>setModalNota(null)} style={btn('secondary')}>Cancelar</button>
              <button onClick={handleSave} disabled={saving || !form.texto.trim()} style={{ ...btn('primary'), opacity: (saving || !form.texto.trim()) ? 0.6 : 1 }}>{saving ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </div>
        </Modal>
      )}

      {delTarget && (
        <Modal title="Eliminar nota" onClose={()=>setDelTarget(null)}>
          <p style={{ fontSize:'13px', color:'var(--text-2)', marginBottom:'20px' }}>¿Eliminar esta nota? Esta acción no se puede deshacer.</p>
          <div style={{ display:'flex', justifyContent:'flex-end', gap:'8px' }}>
            <button onClick={()=>setDelTarget(null)} style={btn('secondary')}>Cancelar</button>
            <button onClick={()=>handleDelete(delTarget)} style={btn('danger')}>Eliminar</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

const TABS_LIST = [
  { key:'CATALOGO',    label:'Catálogo' },
  { key:'DIARIO',      label:'Libro Diario' },
  { key:'RETENCIONES', label:'Retenciones' },
  { key:'VENTAS',      label:'L. Ventas' },
  { key:'COMPRAS',     label:'L. Compras' },
  { key:'MAYOR',      label:'Libro Mayor' },
  { key:'RESULTADOS', label:'Est. Resultados' },
  { key:'BALANCE',    label:'Balance Gral.' },
  { key:'ISO',         label:'ISO' },
  { key:'ISR',         label:'ISR' },
  { key:'NOTAS',       label:'Notas' },
  { key:'BITACORA',   label:'Bitácora' },
]

function CuentaSearch({ cuentas, value, onChange, style, onAddNueva }) {
  const [query, setQuery]   = useState('')
  const [open, setOpen]     = useState(false)
  const [cursor, setCursor] = useState(-1)
  const wrapRef = useRef(null)

  const selected = cuentas.find(c => c.id === value)

  const filtered = query.length === 0
    ? []
    : cuentas.filter(c => {
        const q = query.toLowerCase()
        return c.codigo.startsWith(q) || c.nombre.toLowerCase().includes(q)
      }).slice(0, 12)

  const mostrarDropdown = open && (filtered.length > 0 || (query.length > 0 && onAddNueva))

  useEffect(() => {
    const handler = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const select = (c) => {
    onChange(c.id)
    setQuery('')
    setOpen(false)
    setCursor(-1)
  }

  const handleKey = (e) => {
    if (!open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(p => Math.min(p + 1, filtered.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setCursor(p => Math.max(p - 1, 0)) }
    if (e.key === 'Enter' && cursor >= 0) { e.preventDefault(); select(filtered[cursor]) }
    if (e.key === 'Escape') { setOpen(false); setQuery('') }
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%' }}>
      <input
        value={open ? query : (selected ? `${selected.codigo} — ${selected.nombre}` : '')}
        onChange={e => { setQuery(e.target.value); setOpen(true); setCursor(-1) }}
        onFocus={() => { setOpen(true); setQuery('') }}
        onKeyDown={handleKey}
        placeholder="— Buscar cuenta —"
        style={{ ...style, cursor: 'text' }}
      />
      {mostrarDropdown && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 999,
          background: 'var(--card-bg)', border: '1px solid var(--border)',
          borderRadius: '10px', marginTop: '2px', overflow: 'hidden',
          boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
        }}>
          {filtered.length === 0 && query.length > 0 && (
            <div style={{ padding:'8px 12px', fontSize:'12px', color:'var(--text-muted)', fontStyle:'italic' }}>
              Sin resultados para "{query}"
            </div>
          )}
          {filtered.map((c, i) => (
            <div key={c.id} onMouseDown={() => select(c)}
              style={{
                padding: '7px 12px', fontSize: '12px', cursor: 'pointer',
                background: i === cursor ? 'var(--accent)' : 'transparent',
                color: i === cursor ? '#fff' : 'var(--text-1)',
                display: 'flex', gap: '8px', alignItems: 'center',
              }}>
              <span style={{ fontWeight: '700', minWidth: '38px', color: i === cursor ? '#fff' : 'var(--accent)', fontFamily: 'monospace' }}>{c.codigo}</span>
              <span>{c.nombre}</span>
            </div>
          ))}
          {onAddNueva && (
            <div onMouseDown={() => { setOpen(false); onAddNueva(query) }}
              style={{
                padding:'8px 12px', fontSize:'12px', cursor:'pointer',
                borderTop: filtered.length > 0 ? '1px solid var(--border)' : 'none',
                color:'var(--accent)', fontWeight:'600',
                display:'flex', alignItems:'center', gap:'6px',
                background:'transparent',
              }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              Agregar nueva cuenta al catálogo
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function ContabilidadCompleta({ userId, empresaId, empresaNombre = '' }) {
  const [tab,       setTab]       = useState(() => localStorage.getItem('cc_tab') || 'DIARIO')
  const [cuentas,   setCuentas]   = useState([])
  const [asientos,  setAsientos]  = useState([])
  const [auditoria, setAuditoria] = useState([])
  const [loading,   setLoading]   = useState(true)
  const [loadError, setLoadError] = useState(null)

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const [{ data:c, error:ec }, { data:a, error:ea }, { data:aud }] = await Promise.all([
        supabase.from('conta_cuentas').select('*').eq('empresa_id', empresaId).order('codigo'),
        supabase.from('conta_asientos').select('*, conta_lineas(*, conta_cuentas(id,codigo,nombre,tipo))').eq('empresa_id', empresaId).order('fecha', { ascending:false }),
        supabase.from('conta_auditoria').select('*').eq('empresa_id', empresaId).order('fecha', { ascending:false }),
      ])
      if (ec) { setLoadError('Error al cargar cuentas: ' + ec.message); setLoading(false); return }
      if (ea) { setLoadError('Error al cargar asientos: ' + ea.message); setLoading(false); return }
      let cuentasFinal = c || []
      setCuentas(cuentasFinal)
      setAsientos(a||[])
      setAuditoria(aud||[])
    } catch(e) {
      setLoadError('Error inesperado: ' + e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const changeTab = (k) => { setTab(k); localStorage.setItem('cc_tab', k) }

  if (loading) return (
    <div style={{ display:'flex', justifyContent:'center', padding:'60px', color:'var(--text-muted)', fontSize:'14px' }}>Cargando…</div>
  )

  return (
    <div>
      {loadError && (
        <div style={{ marginBottom:'16px', padding:'12px 16px', background:'#fee2e2', borderRadius:'10px', border:'1px solid #fca5a5', fontSize:'13px', color:'#dc2626' }}>
          {loadError}
        </div>
      )}
      {/* Tabs */}
      <div style={{ display:'flex', gap:'4px', marginBottom:'28px', overflowX:'auto', paddingBottom:'4px', flexWrap:'nowrap' }}>
        {TABS_LIST.map(t => (
          <button key={t.key} onClick={() => changeTab(t.key)} style={{
            padding:'7px 14px', borderRadius:'8px', border:'none', fontSize:'13px', whiteSpace:'nowrap',
            fontWeight: tab===t.key ? '600':'400',
            background: tab===t.key ? 'var(--accent)' : 'var(--inner-bg)',
            color: tab===t.key ? '#fff' : 'var(--text-muted)',
            transition:'all 0.15s', cursor:'pointer',
          }}>
            {t.label}
          </button>
        ))}
      </div>

      {tab==='CATALOGO'   && <CatalogTab  cuentas={cuentas}  onReload={load} userId={userId} empresaId={empresaId} />}
      {tab==='DIARIO'     && <DiarioTab   cuentas={cuentas}  asientos={asientos} onReload={load} userId={userId} empresaId={empresaId} empresaNombre={empresaNombre} />}
      {tab==='RETENCIONES' && <LibroRetencionesTab empresaId={empresaId} userId={userId} empresaNombre={empresaNombre} />}
      {tab==='VENTAS'      && <LibroSATTab tipo="VENTA"  empresaId={empresaId} userId={userId} empresaNombre={empresaNombre} />}
      {tab==='COMPRAS'     && <LibroSATTab tipo="COMPRA" empresaId={empresaId} userId={userId} empresaNombre={empresaNombre} />}
      {tab==='MAYOR'      && <MayorTab    cuentas={cuentas}  asientos={asientos} empresaNombre={empresaNombre} />}
      {tab==='RESULTADOS' && <ResultadosTab cuentas={cuentas} asientos={asientos} empresaNombre={empresaNombre} />}
      {tab==='BALANCE'    && <BalanceTab   cuentas={cuentas} asientos={asientos} empresaNombre={empresaNombre} />}
      {tab==='ISO'        && <ISOTab       empresaId={empresaId} userId={userId} cuentas={cuentas} asientos={asientos} />}
      {tab==='ISR'        && <ISRTab       empresaId={empresaId} userId={userId} cuentas={cuentas} asientos={asientos} empresaNombre={empresaNombre} />}
      {tab==='NOTAS'      && <NotasTab     empresaId={empresaId} userId={userId} />}
      {tab==='BITACORA'   && <BitacoraTab  auditoria={auditoria} cuentas={cuentas} />}
    </div>
  )
}
