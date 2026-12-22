import { Equals, IsInt, IsString, Max, MaxLength, Min } from "class-validator";

export class PublishLegalDraftDto {
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  revision!: number;

  @Equals(true, { message: "Confirma que el responsable ha revisado esta versión." })
  approved!: boolean;
}

// Empty strings are valid in a draft. Documents contain plain text, with
// paragraph breaks; they are not HTML templates.
export class SaveLegalDraftDto {
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER - 1)
  revision!: number;

  @IsString()
  @MaxLength(250)
  legalName!: string;

  @IsString()
  @MaxLength(32)
  taxId!: string;

  @IsString()
  @MaxLength(500)
  fiscalAddress!: string;

  @IsString()
  @MaxLength(254)
  contactEmail!: string;

  @IsString()
  @MaxLength(1000)
  registryDetails!: string;

  @IsString()
  @MaxLength(20000)
  privacy!: string;

  @IsString()
  @MaxLength(20000)
  terms!: string;

  @IsString()
  @MaxLength(20000)
  legalNotice!: string;
}
