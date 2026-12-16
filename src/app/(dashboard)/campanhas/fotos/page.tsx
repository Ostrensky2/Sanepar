import { FieldPhotoGallery } from "@/components/field-photo-gallery";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";

export default function CampanhasFotosPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Campanhas"
        title="Fotos de campo"
        description="Todas as fotos de campo já enviadas ao app, num lugar só, com o ponto, a data e os dados do registro."
        tabs={<SectionTabs />}
      />
      <FieldPhotoGallery />
    </div>
  );
}
