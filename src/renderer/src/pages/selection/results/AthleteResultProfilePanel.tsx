import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import type { AthleteResultProfile } from '@shared/selection-scoring/athlete-result-profile';
import { Avatar, Badge, Button, Modal, Spinner } from '@/components/ui';
import { AthleteProfileCharts } from './AthleteProfileCharts';

interface Props {
  contentId: number;
  athleteId: number | null;
  onClose: () => void;
  onOpenExam: (examId: number) => void;
}

export function AthleteResultProfilePanel({ contentId, athleteId, onClose, onOpenExam }: Props) {
  const { data: profile, isPending } = useQuery({
    queryKey: ['selectionResults', 'getAthleteProfile', contentId, athleteId],
    queryFn: () => ipc<AthleteResultProfile | null>('selectionResults:getAthleteProfile', contentId, athleteId!),
    enabled: contentId > 0 && athleteId != null && athleteId > 0,
  });

  return (
    <Modal
      open={athleteId != null}
      onClose={onClose}
      title="Hồ sơ kết quả VĐV"
      xl
    >
      {isPending || !profile ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
            <div className="flex items-center gap-3">
              <Avatar name={profile.athlete.full_name} src={profile.athlete.avatar_path} size={52} />
              <div>
                <h2 className="text-lg font-bold">{profile.athlete.full_name}</h2>
                <p className="text-sm text-[var(--text-muted)]">
                  {profile.athlete.athlete_code ?? `VDV-${profile.athlete.athlete_id}`}
                  {' · '}{profile.content.scoring_template}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {profile.aggregate_rank != null && (
                <Badge color="gold">Hạng {profile.aggregate_rank}</Badge>
              )}
              <Badge color={profile.best_passed ? 'green' : 'red'}>
                {profile.best_score > 0 ? (profile.best_passed ? 'Đạt' : 'Không đạt') : 'Chưa chấm'}
              </Badge>
              <span className="text-2xl font-bold tabular-nums text-[var(--accent)]">
                {profile.best_score > 0 ? `${profile.best_score} đ` : '—'}
              </span>
            </div>
          </div>

          <AthleteProfileCharts profile={profile} />

          <div className="flex justify-end gap-2">
            {profile.best_attempt && (
              <Button onClick={() => {
                onOpenExam(profile.best_attempt!.exam_id);
                onClose();
              }}>
                Xem phiếu phiên tốt nhất
              </Button>
            )}
            <Button variant="ghost" onClick={onClose}>
              <X size={16} /> Đóng
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
