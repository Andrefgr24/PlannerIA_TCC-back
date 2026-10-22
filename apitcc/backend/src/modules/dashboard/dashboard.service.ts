import { RowDataPacket } from 'mysql2'
import { pool } from '../../config/database'

export class DashboardService {
  async getMetrics() {
    const [studentsCount] = await pool.query<RowDataPacket[]>(
      'SELECT COUNT(id) AS total, COUNT(CASE WHEN possui_necessidades_especificas = 1 THEN 1 END) AS pei FROM estudantes WHERE status_matricula = \'Ativo\''
    )

    const [plansCount] = await pool.query<RowDataPacket[]>(
      'SELECT COUNT(id) AS total FROM planejamentos WHERE status != \'Arquivado\''
    )

    const [gedCount] = await pool.query<RowDataPacket[]>(
      'SELECT COUNT(id) AS total FROM ged_recursos'
    )

    const [classesCount] = await pool.query<RowDataPacket[]>(
      'SELECT COUNT(id) AS total FROM turmas'
    )

    const totalStudents = Number(studentsCount[0]?.total) || 0
    const peiStudents = Number(studentsCount[0]?.pei) || 0
    const peiPercentage = totalStudents > 0 ? ((peiStudents / totalStudents) * 100).toFixed(1) : '0.0'
    const totalClasses = Number(classesCount[0]?.total) || 0
    const totalPlans = Number(plansCount[0]?.total) || 0
    const totalGed = Number(gedCount[0]?.total) || 0

    // Cálculo dinâmico do índice de adaptação DUA
    const [scoreAvg] = await pool.query<RowDataPacket[]>(
      'SELECT AVG(score) AS media, COUNT(id) AS total FROM adaptacao_avaliacoes'
    )

    let adaptationRateVal = '0.0%'
    if (Number(scoreAvg[0]?.total) > 0) {
      const avg = Number(scoreAvg[0]?.media) || 0
      adaptationRateVal = `${((avg / 5) * 100).toFixed(1)}%`
    } else if (totalStudents > 0) {
      if (peiStudents === 0) {
        adaptationRateVal = '100.0%'
      } else {
        const [peiWithAdap] = await pool.query<RowDataPacket[]>(`
          SELECT COUNT(DISTINCT e.id) as total
          FROM estudantes e
          JOIN peis p ON p.estudante_id = e.id
          WHERE e.possui_necessidades_especificas = 1
        `)
        const withAdap = Number(peiWithAdap[0]?.total) || 0
        adaptationRateVal = `${((withAdap / peiStudents) * 100).toFixed(1)}%`
      }
    }

    return {
      metricCards: [
        {
          title: 'Total de Estudantes',
          value: totalStudents,
          badge: `${totalClasses} Turmas Ativas`,
          subtext: 'Matrículas ativas no ano letivo 2026',
          bgClass: 'bg-brand-50',
          textClass: 'text-brand-600',
          badgeClass: 'bg-emerald-50 text-emerald-700'
        },
        {
          title: 'Estudantes com PEI',
          value: peiStudents,
          badge: `${peiPercentage}% do corpo discente`,
          subtext: 'Acompanhamento inclusivo ativo',
          bgClass: 'bg-amber-50',
          textClass: 'text-amber-600',
          badgeClass: 'bg-amber-50 text-amber-700'
        },
        {
          title: 'Índice de Adaptação DUA',
          value: adaptationRateVal,
          badge: totalStudents > 0 ? 'Métrica Consolidada' : 'Sem registros',
          subtext: 'Alinhamento com a BNCC e DUA',
          bgClass: 'bg-orange-50',
          textClass: 'text-orange-600',
          badgeClass: 'bg-emerald-50 text-emerald-700'
        },
        {
          title: 'Planos DUA Validados',
          value: totalPlans,
          badge: totalPlans > 0 ? `${totalPlans} Ativos` : '0 Ativos',
          subtext: 'Rotinas com estratégias inclusivas',
          bgClass: 'bg-rose-50',
          textClass: 'text-rose-600',
          badgeClass: 'bg-brand-50 text-brand-700'
        }
      ],
      quickStats: {
        totalStudents,
        peiStudents,
        totalPlans,
        totalGed
      }
    }
  }

  async getRecentPlans() {
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT 
        p.id,
        p.codigo_externo,
        p.titulo AS title,
        p.tipo_ciclo AS type,
        p.componente_curricular AS subject,
        p.status,
        t.nome AS className
      FROM planejamentos p
      LEFT JOIN turmas t ON t.id = p.turma_id
      ORDER BY p.created_at DESC
      LIMIT 4
    `)

    return rows.map(r => ({
      id: r.codigo_externo || `plan-${r.id}`,
      className: r.className || 'Sem turma',
      title: r.title,
      type: r.type,
      subject: r.subject,
      status: r.status
    }))
  }

  async getAlerts() {
    // Buscar alertas reais de estudantes com necessidades específicas ou avaliações
    const [peiAlerts] = await pool.query<RowDataPacket[]>(`
      SELECT e.id, e.nome_completo, e.perfil_inclusivo, p.status, p.data_ultima_revisao
      FROM estudantes e
      JOIN peis p ON p.estudante_id = e.id
      WHERE e.possui_necessidades_especificas = 1
      ORDER BY p.updated_at DESC
      LIMIT 3
    `)

    if (peiAlerts.length > 0) {
      return peiAlerts.map((a, i) => ({
        id: a.id,
        studentName: a.nome_completo,
        badge: a.status === 'Atualizado' ? 'PEI Ativo' : 'Revisão PEI',
        text: `Perfil: ${a.perfil_inclusivo}. Última revisão registrada em ${a.data_ultima_revisao || 'recente'}.`,
        type: a.status === 'Atualizado' ? 'success' : 'warning'
      }))
    }

    return []
  }
}
