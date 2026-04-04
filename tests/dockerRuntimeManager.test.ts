import { describe, expect, it } from 'vitest';
import { DockerRuntimeManager } from '../src/main/services/dockerRuntimeManager';

describe('dockerRuntimeManager', () => {
  it('preserva os nomes reais dos FASTQ no docker run', () => {
    const manager = new DockerRuntimeManager({
      engine: {
        repository: 'ghcr.io/brennovmh/arriba-ui-engine',
        tag: '2026.03-hg38-v1',
        image: 'ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1',
        platform: 'linux/amd64',
        containerWorkspace: '/data'
      },
      onLog: () => undefined
    });

    const args = manager.buildRunArgs(
      {
        sampleName: 'SampleA',
        fastqR1: 'C:\\data\\patient_01_R1.fastq.gz',
        fastqR2: 'C:\\data\\patient_01_R2.fastq.gz',
        outputDir: 'C:\\results',
        genomePreset: 'hg38'
      },
      'C:\\results\\SampleA_2026-03-28T12-00-00',
      {
        version: '2026.03-hg38-v1',
        baseDir: 'C:\\refs\\2026.03-hg38-v1',
        starIndexDir: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\star',
        annotationGtf: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\annotation.gtf',
        genomeFasta: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\genome.fa',
        blacklist: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\blacklist.tsv.gz',
        knownFusions: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\known_fusions.tsv.gz',
        proteinDomains: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\protein_domains.gff3'
      },
      8,
      '/data/output/logs/arriba-extra-args.txt'
    );

    expect(args).toContain('INPUT_R1_PATH=/data/input/patient_01_R1.fastq.gz');
    expect(args).toContain('INPUT_R2_PATH=/data/input/patient_01_R2.fastq.gz');
    expect(args).toContain('type=bind,source=C:\\data,target=/data/input,readonly');
    expect(args).toContain('type=bind,source=C:\\refs\\2026.03-hg38-v1,target=/data/references,readonly');
  });

  it('isola mounts quando R1 e R2 estão em diretórios diferentes', () => {
    const manager = new DockerRuntimeManager({
      engine: {
        repository: 'ghcr.io/brennovmh/arriba-ui-engine',
        tag: '2026.03-hg38-v1',
        image: 'ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1',
        platform: 'linux/amd64',
        containerWorkspace: '/data'
      },
      onLog: () => undefined
    });

    const args = manager.buildRunArgs(
      {
        sampleName: 'SampleB',
        fastqR1: 'D:\\inputs\\lane1\\patient_02_R1.fastq.gz',
        fastqR2: 'E:\\inputs\\lane2\\patient_02_R2.fastq.gz',
        outputDir: 'C:\\results',
        genomePreset: 'hg38'
      },
      'C:\\results\\SampleB_2026-03-28T12-00-00',
      {
        version: '2026.03-hg38-v1',
        baseDir: 'C:\\refs\\2026.03-hg38-v1',
        starIndexDir: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\star',
        annotationGtf: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\annotation.gtf',
        genomeFasta: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\genome.fa',
        blacklist: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\blacklist.tsv.gz',
        knownFusions: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\known_fusions.tsv.gz',
        proteinDomains: 'C:\\refs\\2026.03-hg38-v1\\references\\hg38\\protein_domains.gff3'
      },
      12,
      '/data/output/logs/arriba-extra-args.txt'
    );

    expect(args).toContain('type=bind,source=D:\\inputs\\lane1,target=/data/input/r1,readonly');
    expect(args).toContain('type=bind,source=E:\\inputs\\lane2,target=/data/input/r2,readonly');
    expect(args).toContain('INPUT_R1_PATH=/data/input/r1/patient_02_R1.fastq.gz');
    expect(args).toContain('INPUT_R2_PATH=/data/input/r2/patient_02_R2.fastq.gz');
  });
});
