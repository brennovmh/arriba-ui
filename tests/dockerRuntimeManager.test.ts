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
        containerWorkspace: '/workspace'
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
      '/workspace/output/logs/arriba-extra-args.txt'
    );

    expect(args).toContain('INPUT_R1_PATH=/workspace/input/patient_01_R1.fastq.gz');
    expect(args).toContain('INPUT_R2_PATH=/workspace/input/patient_01_R2.fastq.gz');
    expect(args).toContain('type=bind,source=C:\\data\\patient_01_R1.fastq.gz,target=/workspace/input/patient_01_R1.fastq.gz,readonly');
    expect(args).toContain('type=bind,source=C:\\data\\patient_01_R2.fastq.gz,target=/workspace/input/patient_01_R2.fastq.gz,readonly');
  });
});
