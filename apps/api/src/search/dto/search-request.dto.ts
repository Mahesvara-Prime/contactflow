import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class SearchRequestDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  company!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  role?: string;

  /** Domaine corporate — prioritaire pour Hunter Domain Search (ex. entreprise.com) */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  domain?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  personFirstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  personLastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  personFullName?: string;

  /** Nombre max de fiches (1–100). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
