// O topo da grade de fotos (decisão do Pedro, dezembro de 2026): o h1 diz o que
// a pessoa está vendo, e a linha de baixo completa, com a contagem no fim.
// Função pura: a rota junta os dados, e o h1, a linha e o <title> saem daqui.

import { contarMidia } from "./formato";
import {
  dataSemSemanaPtBr,
  nomePublicoDoDia,
  type DiaDoRetiro,
  type FiltrosGrade,
} from "./galeria";
import type { Turno } from "./turnos";

const TURNO_POR_EXTENSO: Record<Turno, string> = {
  manha: "de manhã",
  tarde: "à tarde",
  noite: "à noite",
};

export interface DadosDoTopo {
  filtros: FiltrosGrade;
  dias: DiaDoRetiro[];
  // o momento ligado, com o turno dele (nulo = momento sem dia lógico)
  momento: { nome: string; turno: Turno | null } | null;
  // só o que tem foto pública: o que não está nas listas não existe para a grade
  musicas: string[];
  eventos: { id: number; nome: string; data: string }[];
  albuns: { id: number; nome: string; grupo: string | null; cor: string | null }[];
  fotos: number;
  videos: number;
  pagina: number;
  paginas: number;
}

export interface Topo {
  titulo: string;
  // só no álbum: o coração antes do nome (cor nula = álbum sem cor)
  coracao: { cor: string | null } | null;
  // vazia = não aparece
  linha: string;
}

export function topoDaGrade(dados: DadosDoTopo): Topo {
  const { fotos, videos, pagina, paginas } = dados;
  const { titulo, antes, coracao = null } = oQueSeVe(dados);
  const partes = [
    ...antes,
    contarMidia(fotos, videos),
    paginas > 1 ? `página ${pagina} de ${paginas}` : "",
  ];
  return { titulo, coracao, linha: partes.filter(Boolean).join(" · ") };
}

export function tituloDaAba(titulo: string, retiro: string): string {
  return [titulo, retiro, "Grupo Recomeçar"].join(" | ");
}

// O título e o que vem antes da contagem.
interface OQueSeVe {
  titulo: string;
  antes: string[];
  coracao?: Topo["coracao"];
}

// Música, evento ou álbum na URL sem nenhuma foto pública.
const NAO_EXISTE: OQueSeVe = { titulo: "Fotos", antes: [] };

function oQueSeVe({
  filtros,
  dias,
  momento,
  musicas,
  eventos,
  albuns,
}: DadosDoTopo): OQueSeVe {
  if (filtros.album) {
    const album = albuns.find((a) => a.id === filtros.album);
    if (!album) return NAO_EXISTE;
    return {
      titulo: album.nome,
      antes: album.grupo ? [album.grupo] : [],
      coracao: { cor: album.cor },
    };
  }
  if (filtros.evento) {
    const evento = eventos.find((e) => e.id === filtros.evento);
    if (!evento) return NAO_EXISTE;
    return { titulo: evento.nome, antes: ["Preparação", dataSemSemanaPtBr(evento.data)] };
  }
  // a música vem da URL sem conferência: só entra na tela a que tem foto pública
  const musica = musicas.find((m) => m === filtros.musica);
  const dia = dias.find((d) => d.ordinal === filtros.dia);
  // foto sem momento não tem turno: o Geral fica só com o dia
  const ligado = filtros.momento === "geral" ? { nome: "Geral", turno: null } : momento;
  if (ligado) {
    return {
      titulo: ligado.nome,
      antes: [
        ...(dia ? [diaETurno(dia, ligado.turno)] : []),
        ...(musica ? [`Música: ${musica}`] : []),
      ],
    };
  }
  const quando = dia ? diaETurno(dia, filtros.turno) : null;
  if (filtros.musica) {
    if (!musica) return NAO_EXISTE;
    return { titulo: musica, antes: ["Música", ...(quando ? [quando] : [])] };
  }
  return { titulo: quando ?? "Todas as fotos", antes: [] };
}

function diaETurno(dia: DiaDoRetiro, turno: Turno | null | undefined): string {
  const nome = nomePublicoDoDia(dia);
  return turno ? `${nome} ${TURNO_POR_EXTENSO[turno]}` : nome;
}
